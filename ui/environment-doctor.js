// Server-side facts only; this panel never exposes data from the open design.
export function mountEnvironmentDoctor(root, load, save) {
  const check=root.getElementById('doctorCheck'), output=root.getElementById('doctorResult');
  const download=root.getElementById('doctorDownload');
  let latest=null;
  check.onclick=async()=>{
    check.disabled=true; download.disabled=true; latest=null;
    output.textContent='正在检查服务端环境…';
    try {
      const report=await load(), h=report.host;
      const summary=root.createElement('p');
      summary.textContent=[h.system,h.arch,'Python '+h.python,h.libc].filter(Boolean).join(' · ');
      output.replaceChildren(summary);
      for (const row of report.tools) {
        const p=root.createElement('p'), title=root.createElement('strong');
        title.textContent=row.name+'：'+row.label+(row.implementation?'（'+row.implementation+' · '+row.source+'）':'');
        p.append(title,root.createElement('br'),row.purpose+'。'+row.guidance);output.append(p);
      }
      latest=report; download.disabled=false;
    } catch {output.textContent='无法读取服务端环境。请确认本地服务仍在运行，再试一次。';}
    finally {check.disabled=false;}
  };
  download.onclick=()=>{if(latest)save('digital-canvas-environment.json',JSON.stringify(latest,null,2),'application/json');};
}
