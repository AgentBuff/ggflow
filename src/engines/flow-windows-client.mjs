import {spawn} from "node:child_process";
import path from "node:path";

// One short-lived UI Automation process per operation. The renderer has no
// generic action/selector endpoint. Only this module talks to the local helper.
export function windowsClient({helper=path.join(typeof __dirname==="string" ? __dirname : path.dirname(path.resolve(process.argv[1] || "dist/server.cjs")),"windows","flow-ui.exe"), start=spawn, timeout=35_000}={}) {
  return async function withClient(operation,signal) {
    signal?.throwIfAborted();
    const env={};
    for(const name of ["SystemRoot","SystemDrive","LOCALAPPDATA","APPDATA","USERPROFILE","ProgramFiles","ProgramFiles(x86)","ProgramW6432","TEMP","TMP","PUBLIC","ProgramData","ALLUSERSPROFILE","HOMEDRIVE","HOMEPATH","USERNAME","USERDOMAIN","WINDIR","COMSPEC","PATH"]){
      if(process.env[name])env[name]=process.env[name];
    }
    const child=start(helper,["--stdio"],{windowsHide:true,stdio:["pipe","pipe","ignore"],env});
    let buffer="",pending,ended=false;
    function finish() {
      if(ended)return;
      ended=true;
      const task=pending;
      pending=undefined;
      task?.reject(signal?.reason || new Error("Windows Flow helper unavailable"));
      child.stdin.destroy();
      if(child.exitCode===null)child.kill();
    }
    const timer=setTimeout(finish,timeout);
    signal?.addEventListener("abort",finish,{once:true});
    child.on("error",finish);
    child.once("close",finish);
    child.stdin.on("error",finish);
    child.stdout.on("error",finish);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data",part=>{
      buffer+=part;
      if(!pending || buffer.length>2*1024*1024)return finish();
      const line=buffer.indexOf("\n");
      if(line<0)return;
      if(line!==buffer.length-1)return finish();
      try{
        const value=JSON.parse(buffer);
        if(!value || typeof value!=="object" || Array.isArray(value))return finish();
        buffer="";
        pending.resolve(value);
        pending=undefined;
      }catch{finish();}
    });
    function call(command,...args){
      signal?.throwIfAborted();
      if(ended || pending || !["support","windows","open","show","exists","snapshot","action"].includes(command))throw new Error("Invalid Windows Flow request");
      const line=[command,...args.map(v=>Buffer.from(String(v),"utf8").toString("hex"))].join("\t");
      if(line.length>65536)throw new Error("Windows Flow request too large");
      return new Promise((resolve,reject)=>{
        pending={resolve,reject};
        child.stdin.write(line+"\n");
      });
    }
    try{return await operation({call});}
    finally{
      clearTimeout(timer);
      signal?.removeEventListener("abort",finish);
      finish();
    }
  };
}
