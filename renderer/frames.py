"""Deterministic, network-independent motion templates. Strings are painted as pixels."""
from functools import lru_cache
import math
from pathlib import Path
import textwrap

import numpy as np
from PIL import Image, ImageDraw, ImageFont

WHITE = '#fff7fa'
INK = '#12060b'
ROSE = '#ffb6d5'
MUTED = '#beaab2'
LINE = '#4f303f'
AMBER = '#ffc187'
SURFACE = '#21101b'
MONO = 'dm-mono/DMMono_400Regular'
BOLD = 'inter/Inter_700Bold'
REG = 'inter/Inter_400Regular'


@lru_cache(maxsize=128)
def font(size, face=BOLD):
    installed = Path('/usr/share/fonts/truetype/artifacts') / (face + '.ttf')
    fallback = {MONO: 'DejaVuSansMono', REG: 'DejaVuSans', BOLD: 'DejaVuSans-Bold'}
    return ImageFont.truetype(str(installed) if installed.exists() else fallback[face] + '.ttf', size)


def ease(t):
    return 1 - (1 - min(1, max(0, t)))**3


def dots(canvas, x, y, r, t):
    # Displaced latitudes, projected in depth and grouped into intensity bands.
    a, b = np.mgrid[0:np.pi:86j, 0:2*np.pi:152j]
    b += t * .17
    z = np.sin(a) * np.sin(b)
    h = np.cos(a)
    u = np.sin(a) * np.cos(b)
    s = (1 + .09 * np.sin(5*a - t*1.15 + 3*b) * np.sin(a)
           + .08 * np.sin(3*a + 3*b + t*.9) * np.sin(a)
           + .06 * np.cos(7*a + t*.7))
    scale = r*s/(1-z*.13)
    v = h * math.cos(.42) + z * math.sin(.42)
    xs = x + (u * .84 - v * .55) * scale
    ys = y + (u * .55 + v * .84) * scale
    brightness = np.clip((z*.56 + .51) + .26 * np.sin(5*a - 2*b + t)*np.sin(a), 0, 1)
    bands = np.uint8(brightness * 8)
    xy = np.column_stack((xs.ravel(), ys.ravel())).astype('int32')
    for i in range(9):
        light = (i/8)**1.5
        color = tuple(round(c * light + m) for c, m in zip((196, 168, 183), (59, 14, 30)))
        pts = xy[bands.ravel() == i]
        for dx, dy in ([(0,0)] if i < 2 else
                       [(0,0),(0,1),(1,0),(1,1)] if i < 6 else
                       [(0,0),(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(1,1),(-1,1),(1,-1)]):
            canvas.point((pts + [dx,dy]).flatten().tolist(), fill=color)


class Frame:
    def __init__(self, aspect, project, scenes, sample):
        self.tall = aspect == 'portrait'
        self.w, self.h = (1080,1920) if self.tall else (1920,1080)
        self.margin = 81 if self.tall else 132
        self.project, self.scenes, self.sample = project, scenes, sample
        self.body = self.w - 2*self.margin
        self.background = self.backdrop()

    def backdrop(self):
        y, x = np.mgrid[0:1:480j,0:1:480j]
        glow = np.exp(-((x - .81)**2 * 12 + (y-.28)**2 * 5))
        haze = np.exp(-((x - .02)**2 * 11 + (y-.93)**2 * 6))
        data = np.array([7,5,7]) + glow[:,:,None] * [37,6,18] + haze[:,:,None]*[15,4,12]
        im = Image.fromarray(data.astype('uint8')).resize((self.w,self.h), Image.Resampling.BICUBIC)
        draw = ImageDraw.Draw(im)
        for x in range(0, self.w, 30):
            for y in range(0, self.h, 30):
                if y > self.h*.92 or y < self.h*.13:
                    continue
                draw.point((x,y), fill='#533343')
        return im

    def text(self, x, y, value, size, color=WHITE, face=BOLD, anchor='lm', limit=None):
        size = int(size)
        f = font(size, face)
        if limit and f.getlength(value) > limit:
            size = max(23, int(size * limit/f.getlength(value)))
            f = font(size, face)
            if f.getlength(value) > limit:
                value = value[:int(len(value)*limit/f.getlength(value))-2].rstrip() + '…'
        self.draw.text((round(x),round(y)), value, font=f, fill=color, anchor=anchor)

    def rule(self, x1, y, x2, color=LINE, width=2):
        self.draw.line((x1, y, x2, y), fill=color, width=width)

    def pill(self, x, y, label, color=ROSE):
        f = font(30, MONO)
        w = f.getlength(label) + 44
        self.draw.rounded_rectangle((x-w,y-30,x,y+30), 30, fill='#2c1321' if color == ROSE else '#2d1d15',
                                    outline=color, width=1)
        self.text(x - w/2, y-1, label, 30, color, MONO, 'mm')

    def top(self, idx, now):
        x, y = self.margin, (120 if self.tall else 84)
        for delta in (0,19,38):
            self.draw.line((x + delta, y+19, x+delta+14, y-19), ROSE, width=10)
        brand = 'Repo Reverb'
        self.text(x+79,y,brand,39)
        if not self.tall:
            divider = x + 79 + font(39).getlength(brand) + 42
            self.text(divider,y,'/',36,LINE,MONO)
            self.text(divider+65,y,self.project,34,MUTED,MONO,limit=780)
        self.pill(self.w-x,y,'SIMULATED EXAMPLE')
        n = 6
        space = 13
        width = (self.body - space*(n-1))/n
        for j, scene in enumerate(self.scenes):
            a = x+j*(width + space)
            length = min(1,max(0,(now-scene['startMs'])/(scene['endMs']-scene['startMs'])))
            self.rule(a,y+71,a+width,LINE,4)
            if length:
                self.rule(a,y+71,a+width*length,ROSE,4)

    def hero(self, t, close=False):
        x = self.margin
        if self.tall:
            dots(self.draw, 535, 610, 327, t)
            h, s = 1066, 110
        else:
            dots(self.draw, 1405, 530, 314, t)
            h, s = 365, 131
        self.text(x,h,'ROSTERTRIM   /   TAKEAWAY' if close else 'ROSTERTRIM   /   SAMPLE TOUR',32,ROSE,MONO)
        if not close:
            self.text(x, h+145, '3 signups.', s, limit=885)
            self.text(x, h+298 - 12 * ease(t*.66), '2 emails?', s, ROSE, limit=885)
        else:
            self.text(x, h+127, 'Email count ≠', s-12, limit=880)
            self.text(x, h+246, 'attendance.', s-12, ROSE, limit=880)
            if t > 3.05:
                self.text(x, h+371+20*(1-ease(t-3.05)), 'Try ava2@example.org in the guide', 39, WHITE, MONO, limit=880)

    def roster(self, t, flow):
        x = self.margin
        edge = self.w-x
        y = 417 if self.tall else 303
        if not flow:
            title = 'Meet RosterTrim'
        elif t < 5.6:
            title = 'Find the matching rows'
        elif t < 11.2:
            title = 'Normalize the addresses'
        elif t < 15.1:
            title = 'Already seen?'
        else:
            title = 'Two distinct addresses'
        self.text(x, y, title, 90, WHITE, limit=self.body)
        self.text(x, y+107, 'examples/guests.csv' if not flow else
                  ('EMAIL COLUMN' if t < 5.6 else 'TRIM + LOWERCASE' if t < 11.2 else 'EXPECTED RESULT'),37,ROSE,MONO)
        top = y+(210 if self.tall else 185)
        rowh = 215 if self.tall else 114
        size = 42 if self.tall else 54
        unit = font(size, MONO).getlength('A')
        normalized = flow and t > 8
        resolved = flow and t > 11.2
        for j, value in enumerate(('Ava@example.org','lee@example.org',' ava@example.org ')):
            fall = (1-ease((t-j*.17)*1.5)) * 36 if not flow else 0
            ypos = top + j*rowh + fall
            standout = flow and j != 1
            self.rule(x, ypos-rowh*.31,edge)
            self.text(x,ypos,f'0{j+1}',33,MUTED,MONO)
            a = x + (85 if self.tall else 148)
            if normalized:
                value = value.strip().lower()
            highlight = standout and 2.75 < t < 10.65
            self.text(a, ypos, value, size, WHITE if standout or not flow else MUTED, MONO)
            if highlight and (j == 0 or not normalized):
                indices = [0] if j == 0 else [0,len(value)-1]
                for k in indices:
                    u = a + k*unit
                    self.draw.rounded_rectangle((u-1, ypos-size*.565, u+unit, ypos+size*.61),
                                                5, fill=ROSE)
                    if value[k] == ' ':
                        self.rule(u+5,ypos+15,u+unit-5,INK,2)
                    else:
                        self.text(u,ypos,value[k],size,INK,MONO)
            if not flow:
                if not self.tall:
                    self.text(edge, ypos, ('Ava','Lee','Ava')[j], 42, MUTED, REG, 'rm')
                else:
                    self.text(a, ypos+72, ('Ava','Lee','Ava')[j], 40, MUTED, REG)
            if flow:
                check = 11.2+j*.57
                tag = 'YES / SKIP' if j == 2 else 'NO / KEEP'
                tint = AMBER if j == 2 else ROSE
                if t >= check:
                    self.pill(edge,ypos+(80 if self.tall else 0),tag,tint)
                elif j != 1:
                    self.pill(edge,ypos+(80 if self.tall else 0),
                              'MATCH' if normalized else 'COMPARE')
        if resolved and t >= 15.1:
            self.text(x,top+rowh*3+12*(1-ease(t-15.1)), '3 rows, 2 unique emails, 1 duplicate', 39, ROSE, MONO, limit=self.body)

    def terminal(self, t, code):
        x = self.margin
        edge = self.w-x
        y = 454 if self.tall else 295
        title = 'Build a comparison key' if code else 'Run the demo'
        self.text(x,y,title,88,WHITE,limit=self.body)
        left = x + (32 if self.tall else 65)
        top = y + 123
        bottom = top + (745 if self.tall else 412)
        self.draw.rounded_rectangle((x,top,edge,bottom),26,fill='#1b1017',outline=LINE,width=2)
        self.text(left,top+59,'src/roster.js' if code else 'Node 20   /   project root',36,MUTED,MONO)
        self.rule(x+1,top+119,edge-1)
        if code:
            if self.tall:
                lines = [(0,'const key = row.email'),(.9,'  .trim()'), (2.5,'  .toLowerCase()'),
                         (5,'if (seen.has(key)) {'),(6.8, '  duplicates++'), (7.5, '  continue'), (8.3,'}'),(8.8, 'seen.add(key)')]
                offset = 181
                gap = 71
                size = 47
            else:
                lines = [(0,'const key = row.email.trim().toLowerCase()'),
                         (4.85,'if (seen.has(key)) {'), (6.25,'    duplicates++')]
                offset = 191
                gap = 79
                size = 51
            for j, (at, text) in enumerate(lines):
                if t < at:
                    continue
                bright = (j == 0 if not self.tall else j in (1,2)) if t < 4.85 else (j == 1 if not self.tall else j in (3,7))
                self.text(left,top+offset+j*gap,text, size,ROSE if bright else WHITE,MONO,limit=self.body-130)
            if not self.tall and t > 8.75:
                self.rule(left,top+145,edge-65,'#1b1017',40)
                self.draw.rectangle((x+5,top+140,edge-5,bottom-25),fill='#1b1017')
                self.text(left,top+210,'seen.add(key)',55,ROSE,MONO)
                self.text(left,top+310,'kept.push(row)',55,WHITE,MONO)
        else:
            for j, (start, prompt, role) in enumerate([(1.9, 'npm ci', 'Install dependencies'),
                                                       (6.65, 'npm run demo', 'Run the example')]):
                ly = top+(300 if self.tall else 210)+j*(240 if self.tall else 115)
                if t < start - 1.75:
                    continue
                self.text(left,ly,'$',60,ROSE,MONO)
                self.text(left+(0 if self.tall else self.body-130),ly-(93 if self.tall else 0),role,40,
                          MUTED,REG,'lm' if self.tall else 'rm')
                n = max(0, int((t-start)*9))
                typed = prompt[:n] + ('▌' if t >= start and n < len(prompt) else '')
                self.text(left+76,ly,typed,59,WHITE,MONO)

    def generic(self, i, t):
        scene = self.scenes[i]
        x, y = self.margin, (390 if self.tall else 280)
        self.text(x, y, self.project,38,ROSE,MONO,limit=self.body)
        lines = textwrap.wrap(scene['title'], 23 if self.tall else 33, max_lines=2,placeholder='…')
        for line in lines:
            y += 116
            self.text(x,y,line,88,limit=self.body)
        y += 118
        self.rule(x,y-48,self.w-x)
        content = scene['lines'] or [scene['captionText']]
        rows = [line for text in content for line in textwrap.wrap(text, 31 if self.tall else 54)]
        maxrows = 9 if self.tall else max(3,int((836-y)/68)+1)
        compact = rows[:maxrows]
        if len(rows) > maxrows:
            compact[-1] = compact[-1][:30]+'…'
        length = max(.1,(scene['endMs']-scene['startMs'])/1000)
        for j, line in enumerate(compact):
            active = min(len(compact)-1, int((t/length)*len(compact))) == j
            yy = y + j*(84 if self.tall else 68) + 22*(1-ease((t-j*.09)*2))
            self.text(x, yy, line, 45, ROSE if active else WHITE,MONO,limit=self.body)

    def paint(self, index, ms):
        canvas = self.background.copy()
        self.draw = ImageDraw.Draw(canvas)
        self.top(index,ms)
        s = self.scenes[index]
        t = (ms - s['startMs'])/1000
        fixture = self.sample if isinstance(self.sample, bool) else self.sample[index]
        if fixture:
            # Preserve the animated example for untouched scenes after narration edits.
            base_seconds = (5,7,11,19,11,7)[index]
            t *= 1000 * base_seconds / max(1, s['endMs'] - s['startMs'])
        if not fixture:
            self.generic(index, t)
        elif index in (0,5):
            self.hero(t,index==5)
        elif index in (1,3):
            self.roster(t,index==3)
        else:
            self.terminal(t,index==2)
        return canvas
