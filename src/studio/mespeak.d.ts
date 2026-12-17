declare module 'mespeak/src/ESpeak.js' {
  export default class Engine {
    Module: {arguments: string[]}
    FS: {
      root: {write: boolean, contents: Record<string,{contents:number[]}>}
      createPath(parent:string,path:string,read:boolean,write:boolean):void
      createDataFile(path:string,name:string,data:number[],read:boolean,write:boolean):void
    }
    run():void
  }
}
