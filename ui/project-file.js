// Browser-owned file handle: no path guessing or unrestricted server writes.
// This object belongs to one loaded project identity in one workbench.
export const canvasPickerTypes=[{description:"Canvas 工程 JSON",accept:{"application/json":[".json"]}}];
export function nativeOpenAvailable(win=globalThis){return typeof win.showOpenFilePicker==="function";}
export function nativeSaveAvailable(win=globalThis){return typeof win.showSaveFilePicker==="function";}
export function isCanvasProject(obj){return !!(obj&&obj.version===1&&obj.design&&typeof obj.top==="string");}

async function digest(file){
  const bytes=new Uint8Array(await file.arrayBuffer());
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("");
}
export async function readNativeProject(win=globalThis){
  const [handle]=await win.showOpenFilePicker({multiple:false,types:canvasPickerTypes});
  if(!handle)return null;
  const file=await handle.getFile();
  if(file.size>64*1024*1024)throw Error("工程文件超过 64 MiB");
  const text=await file.text(), stamp=await digest(file);
  const project=JSON.parse(text);
  return {file,project,handle,stamp,includeSource:!!Object.keys(project.source_views??{}).length};
}
export function bindProjectFile(picked,projectId,revision){
  if(!picked?.handle||!isCanvasProject(picked.project))return null;
  return {handle:picked.handle,name:picked.file.name,stamp:picked.stamp,
    includeSource:picked.includeSource,projectId,savedRevision:revision};
}
export async function requestWrite(handle){
  if(typeof handle.queryPermission==="function"){
    const p=await handle.queryPermission({mode:"readwrite"});
    if(p!=="granted"){
      const next=await handle.requestPermission({mode:"readwrite"});
      if(next!=="granted")throw Error("未获得原文件写入权限。请重新授权或另存为；原文件未修改。");
    }
  }
}
export async function assertUnchanged(binding){
  let file;
  try{file=await binding.handle.getFile();}
  catch{throw Error("原工程文件已不存在或不可访问，请另存为。");}
  if(await digest(file)!==binding.stamp)
    throw Error("原工程已被其他窗口或程序修改。为避免覆盖，请重新打开原文件或另存为。");
}
export async function writeJson(handle,data){
  const text=JSON.stringify(data,null,2)+"\n";
  const blob=new Blob([text],{type:"application/json"});
  const expected=await digest(blob);
  let writer;
  try{
    writer=await handle.createWritable({keepExistingData:false,mode:"exclusive"});
    await writer.write(blob);
    await writer.close();
  }catch(err){
    if(writer)try{await writer.abort();}catch{}
    throw err;
  }
  // Read back the committed file, including any browser/OS write failure.
  const file=await handle.getFile(),stamp=await digest(file);
  if(stamp!==expected)throw Error("保存后校验失败，文件内容可能被其他程序改动，请检查原文件。");
  return {stamp,name:file.name};
}
export async function saveBoundProject(binding,getData,{request=true}={}){
  if(request)await requestWrite(binding.handle);
  await assertUnchanged(binding);
  const data=await getData(binding.includeSource,binding.projectId);
  await assertUnchanged(binding);
  const written=await writeJson(binding.handle,data);
  return {...binding,...written,savedRevision:data.revision};
}
export async function pickSaveAs(suggestedName,win=globalThis){
  return win.showSaveFilePicker({suggestedName,types:canvasPickerTypes});
}
export async function saveAsProject(handle,data,projectId,includeSource){
  const written=await writeJson(handle,data);
  return {...written,handle,includeSource,projectId,savedRevision:data.revision};
}
