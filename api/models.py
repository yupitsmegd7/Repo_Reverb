"""Validate incoming records. Only the pinned repository analyzer performs outbound reads."""
import json
import re
from typing import Annotated, Literal
from urllib.parse import unquote, urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from renderer.timing import MAX_END_MS, duration_seconds, script_limit

ID = Annotated[str, Field(min_length=1, max_length=256)]
SHORT = Annotated[str, Field(min_length=1, max_length=150)]
LINE = Annotated[str, Field(max_length=300)]
NARRATION = Annotated[str, Field(min_length=1, max_length=1200)]
SECRET = re.compile(r"(?i)-----BEGIN [^\n-]*PRIVATE KEY|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[\w-]{20,}|AKIA[0-9A-Z]{16}")


def safe_json(obj):
    result = json.dumps(obj, allow_nan=False, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    if len(result.encode()) > 2_000_000 or SECRET.search(result):
        raise ValueError("Document exceeds the limit or appears to contain credentials")
    return result


def github_url(value):
    value = value.strip()
    if value.lower().startswith("github.com/"):
        value = "https://" + value
    if len(value) > 600 or re.search(r"[\s\\\x00-\x1f]", value):
        raise ValueError("Invalid URL")
    url = urlsplit(value)
    parts = unquote(url.path).strip("/").split("/")
    if (url.scheme != "https" or url.netloc.lower() != "github.com" or url.query or url.fragment
            or len(parts) < 2 or not re.fullmatch(r"[A-Za-z0-9-]{1,39}", parts[0])
            or not re.fullmatch(r"[\w.-]{1,104}", parts[1], flags=re.ASCII)
            or parts[1] in (".", "..", ".git") or url.path.startswith("//")
            or (len(parts) > 2 and (len(parts) < 4 or parts[2] not in ("tree", "commit", "releases")))
            or (len(parts) > 2 and parts[2] == "releases" and (len(parts) < 5 or parts[3] != "tag"))
            or any(p in ("", ".", "..") or re.search(r"[\s%?#\\\x00-\x1f]", p) for p in parts[2:])):
        raise ValueError("Enter a public https://github.com/owner/repository URL")
    return value


class Scene(BaseModel):
    model_config = ConfigDict(strict=True)
    id: Annotated[str, Field(pattern=r"^[a-zA-Z0-9_:-]{1,64}$")]
    title: Annotated[str, Field(min_length=1, max_length=140)]
    spokenText: NARRATION
    captionText: NARRATION
    startMs: int = Field(ge=0, lt=MAX_END_MS)
    endMs: int = Field(gt=0, le=MAX_END_MS)
    lines: list[LINE] = Field(max_length=12)
    demoStepIds: list[ID] = Field(default_factory=list, max_length=64)


class Render(BaseModel):
    scenes: list[Scene] = Field(min_length=6, max_length=6)
    aspect: Literal["landscape", "portrait"] = "landscape"
    project: SHORT
    commit: str = Field(default="", max_length=64)
    target: str = Field(default="", max_length=1024)
    revision: int = Field(default=0, ge=0)
    analysisVersion: SHORT = "1"
    settings: dict = Field(default_factory=dict)

    @model_validator(mode="after")
    def valid_timing(self):
        if (len({s.id for s in self.scenes}) != 6
                or self.scenes[0].startMs != 0
                or any(s.endMs <= s.startMs or not (s.spokenText.strip() and s.captionText.strip())
                       for s in self.scenes)
                or any(a.endMs > b.startMs for a, b in zip(self.scenes, self.scenes[1:]))):
            raise ValueError("Expected six unique, ordered scenes starting at zero")
        seconds = duration_seconds(self.scenes[-1].endMs)
        if self.settings.get("videoLength", seconds) != seconds:
            raise ValueError("The selected video length does not match the scene timeline")
        limit = script_limit(seconds)
        if sum(len(s.spokenText) for s in self.scenes) > limit:
            raise ValueError(f"Keep the complete script within {limit:,} characters")
        safe_json(self.model_dump())
        return self


class Evidence(BaseModel):
    id: ID
    path: str
    startLine: int = Field(ge=1)
    endLine: int = Field(ge=1)
    sha: ID
    permalink: str
    excerpt: str


AIStatus = Literal["required", "optional", "detected", "local", "none", "unknown"]
EnvName = Annotated[str, Field(pattern=r"^[A-Za-z_][A-Za-z0-9_]*$")]


class CitedDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    evidenceIds: list[ID]


class OverviewBlock(CitedDetail):
    title: str
    text: str


class FileConnection(OverviewBlock):
    detail: str
    evidenceIds: list[ID] = Field(min_length=3, max_length=3)


class AIProvider(CitedDetail):
    name: str
    status: AIStatus
    keys: list[EnvName]
    detail: str


class AIInfo(CitedDetail):
    status: AIStatus
    summary: str
    providers: list[AIProvider]


class Target(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: ID
    name: str
    cwd: str
    claims: list[dict]
    steps: list[dict]
    dependencies: list[dict]
    setup: list[dict]
    overview: list[OverviewBlock] | None = None
    connections: list[FileConnection] | None = None
    ai: AIInfo | None = None


class Tour(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: ID
    name: ID
    owner: ID
    sha: ID
    url: str
    sample: bool
    evidence: list[Evidence]
    targets: list[Target] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_sources(self):
        if not self.sample:
            github_url(self.url)
            if not re.fullmatch("[a-f0-9]{40}", self.sha):
                raise ValueError("Pin a commit")
            expected = f"https://github.com/{self.owner}/{self.name}/blob/{self.sha}/"
        ids = {e.id for e in self.evidence}
        if len(ids) != len(self.evidence) or len({t.id for t in self.targets}) != len(self.targets):
            raise ValueError("Duplicate evidence or target ID")
        for e in self.evidence:
            if (e.sha != self.sha or e.startLine > e.endLine or ".." in e.path.split("/")
                    or e.path.startswith("/") or re.search(r"(^|/)(\.env(?!\.(example|sample|template)$)(?:$|\.)|id_rsa|id_ed25519)|\.(pem|key)$", e.path, re.I)
                    or (not self.sample and not e.permalink.startswith(expected))
                    or (self.sample and (urlsplit(e.permalink).scheme or e.permalink.startswith("//")))):
                raise ValueError("Invalid source reference")
        for t in self.targets:
            claims = [c.get("id") for c in t.claims]
            if not all(isinstance(c, str) for c in claims) or len(claims) != len(set(claims)):
                raise ValueError("Invalid claims")
            details: list[CitedDetail] = [*(t.overview or []), *(t.connections or [])]
            if t.ai is not None:
                details.extend([t.ai, *t.ai.providers])
            if any(i not in ids for item in details for i in item.evidenceIds):
                raise ValueError("Unknown project detail evidence")
            for item in [*t.claims, *t.steps, *t.dependencies, *t.setup]:
                ev = item.get("evidenceIds", [])
                links = item.get("claimIds", [])
                if (not isinstance(ev, list) or not isinstance(links, list)
                        or any(not isinstance(i, str) or i not in ids for i in ev)
                        or any(not isinstance(i, str) or i not in claims for i in links)):
                    raise ValueError("Unknown evidence or claim")
        self.document()
        return self

    def document(self):
        # Preserve the original JSON shape for tours saved before overview and ai.
        return safe_json(self.model_dump(exclude_unset=True))


class Submission(BaseModel):
    url: str | None = None
    tour: Tour | None = None

    @field_validator("url")
    @classmethod
    def validate_url(cls, value):
        return github_url(value) if value is not None else None

    @model_validator(mode="after")
    def exactly_one(self):
        if (self.url is None) == (self.tour is None):
            raise ValueError("Provide a public URL or a completed tour")
        return self


class Edit(BaseModel):
    revision: int = Field(gt=0)
    tour: Tour


class ScenePatch(BaseModel):
    sceneId: ID
    spokenText: NARRATION
    captionText: NARRATION | None = None

    @model_validator(mode="after")
    def valid_patch(self):
        safe_json(self.model_dump())
        return self
