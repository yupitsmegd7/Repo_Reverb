export type Evidence = {id:string;path:string;startLine:number;endLine:number;sha:string;permalink:string;excerpt:string}
export type Claim = {id:string;text:string;basis:'source'|'documented'|'inferred'|'unknown';evidenceIds:string[]}
export type SetupStep = {id:string;phase:'prepare'|'install'|'configure'|'run'|'check'|'test'|'build'|'lint'|'deploy';cwd:string;shell:string;command:string|null;explanation:string;evidenceIds:string[];warning?:string}
export type DemoStep = {id:string;input:string;action:string;result:string;status:'expected'|'illustrative'|'observed';claimIds:string[];evidenceIds:string[]}
export type OverviewBlock = {title:string;text:string;evidenceIds:string[]}
export type AIInfo = {status:'required'|'optional'|'detected'|'local'|'none'|'unknown';summary:string;providers:AIProvider[];evidenceIds:string[]}
export type AIProvider = {name:string;status:AIInfo['status'];keys:string[];detail:string;evidenceIds:string[]}
export type Target = {
 overview?:OverviewBlock[];ai?:AIInfo;connections?:(OverviewBlock & {detail:string})[]
 id:string;name:string;cwd:string;description:string;audience:string;stack:string[];
 setup:SetupStep[];claims:Claim[];steps:DemoStep[];warnings:string[];entries:string[];
 dependencies:{from:string;to:string;evidenceIds:string[]}[]
}
export type Tour = {
 id:string;name:string;owner:string;sha:string;url:string;sample:boolean;createdAt:number;
 read:number;total:number;skipped:string[];license:string;evidence:Evidence[];targets:Target[]
}
export type Settings = {audience:'Classmates'|'Interviewers'|'Hackathon judges'|'Engineers';tone:'Conversational'|'Technical'|'Concise';aspect:'landscape'|'portrait';length:60|120|300|600;videoLength?:60|120}
export type Tab = 'guide'|'video'|'presenter'
export type ToolProps = {
 tour:Tour;target:Target;settings:Settings;updateSettings:(patch:Partial<Settings>)=>void;
 alt:boolean;setAlt:(alt:boolean)=>void;
 stepId:string;selectStep:(stepId:string)=>void;
 navigate:(tab:Tab,stepId?:string)=>void;
 showSource:(evidenceId?:string)=>void;
 notify:(message:string)=>void
}
