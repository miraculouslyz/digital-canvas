// Definition-level geometry, independent of signal direction and bit identity.
export function editModuleInterface(data, commit) {
  const d=document.createElement("dialog");
  d.className="shell-dialog";
  const f=document.createElement("form");
  f.innerHTML='<div class="shell-head"><div><h2>编辑模块引脚</h2><p data-info></p></div><button type="button" class="icon-only" data-close aria-label="关闭">×</button></div><div class="shell-table-wrap"><table class="shell-table"><thead><tr><th>引脚</th><th>位宽</th><th>电气方向</th><th>符号边</th><th>位置 %</th></tr></thead><tbody></tbody></table></div><p class="shell-note">修改应用到此模块的所有实例，连线的实际比特不变。位置从左到右或从上到下，0–100%。修改电气方向可能改变驱动/负载检查；源 RTL 文件不会改写。</p><output class="err" hidden></output><div class="buttons"><button type="button" data-cancel>取消</button><button type="submit" class="primary">应用</button></div>';
  f.querySelector("[data-info]").textContent=data.module+(data.missing?" · 缺少 RTL 定义；未确认方向以 ? 显示":" · 模块定义");
  const tbody=f.querySelector("tbody");
  const select=(values,value)=>{
    const s=document.createElement("select");
    for(const [v,text] of values){const o=document.createElement("option");o.value=v;o.textContent=text;s.append(o);}
    s.value=value;return s;
  };
  const rows=data.ports.map(p=>{
    const row=tbody.insertRow();
    row.insertCell().textContent=p.name;
    row.insertCell().textContent=data.missing?(p.observed_widths?.length?p.observed_widths.join(" / "):"未知"):p.width;
    const dirs=[["input","input"],["output","output"],["inout","inout"]];
    if(data.missing)dirs.unshift(["unknown","? 待确认"]);
    const direction=select(dirs,p.direction);direction.setAttribute("aria-label",p.name+" 方向");row.insertCell().append(direction);
    const side=select([["left","左"],["right","右"],["top","上"],["bottom","下"]],p.anchor.side);side.setAttribute("aria-label",p.name+" 符号边");row.insertCell().append(side);
    const offset=document.createElement("input");Object.assign(offset,{type:"number",min:"0",max:"100",step:"any",required:true,value:String(p.anchor.offset)});offset.setAttribute("aria-label",p.name+" 位置百分比");row.insertCell().append(offset);
    direction.onchange=()=>{side.value=direction.value==="output"?"right":"left";};
    return {name:p.name,direction,side,offset};
  });
  // Drag the little pin handles around the preview box, or edit the table.
  const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 420 196");svg.setAttribute("width","100%");svg.style.maxHeight="180px";svg.style.touchAction="none";
  svg.setAttribute("aria-label","拖动预览图引脚以调整位置");
  const caption=document.createElement("small");caption.textContent="预览：直接拖动圆形引脚到模块的任意一侧。";
  const wrap=f.querySelector(".shell-table-wrap");wrap.before(caption,svg);
  const box={x:105,y:30,w:210,h:130};
  const elem=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(text!=null)el.textContent=text;return el;};
  function redraw(){
    svg.replaceChildren(elem("rect",{x:box.x,y:box.y,width:box.w,height:box.h,rx:5,fill:"none",stroke:"currentColor","stroke-width":1.5}));
    rows.forEach((r,i)=>{
      const v=Math.min(100,Math.max(0,Number(r.offset.value)||0))/100, side=r.side.value;
      const x=side==="left"?box.x:side==="right"?box.x+box.w:box.x+v*box.w;
      const y=side==="top"?box.y:side==="bottom"?box.y+box.h:box.y+v*box.h;
      const color=r.direction.value==="unknown"?"#d28c31":"#3b9bdc";
      const n=elem("circle",{cx:x,cy:y,r:5,fill:color,stroke:"currentColor","data-pin-index":i});
      n.style.cursor="grab";n.append(elem("title",{},r.name));
      svg.append(n,elem("text",{x:x+(side==="left"?-9:side==="right"?9:0),y:y+(side==="top"?-10:side==="bottom"?16:4),"text-anchor":side==="left"?"end":side==="right"?"start":"middle",fill:"currentColor","font-size":10,"pointer-events":"none"},r.name.length>18?r.name.slice(0,16)+"…":r.name));
    });
  }
  for(const r of rows){
    const old=r.direction.onchange;r.direction.onchange=()=>{old();redraw();};
    r.side.onchange=redraw;r.offset.oninput=redraw;
  }
  let drag=null;
  svg.addEventListener("pointerdown",ev=>{const raw=ev.target.getAttribute("data-pin-index");if(raw===null)return;drag=rows[Number(raw)];svg.setPointerCapture(ev.pointerId);ev.preventDefault();});
  svg.addEventListener("pointermove",ev=>{
    if(!drag)return;
    const point=svg.createSVGPoint();point.x=ev.clientX;point.y=ev.clientY;
    const q=point.matrixTransform(svg.getScreenCTM().inverse());
    const clamp=t=>Math.min(1,Math.max(0,t));
    const vertical=clamp((q.y-box.y)/box.h),horizontal=clamp((q.x-box.x)/box.w);
    const candidates=[["left",box.x,box.y+vertical*box.h,vertical],["right",box.x+box.w,box.y+vertical*box.h,vertical],
      ["top",box.x+horizontal*box.w,box.y,horizontal],["bottom",box.x+horizontal*box.w,box.y+box.h,horizontal]];
    candidates.sort((a,b)=>Math.hypot(q.x-a[1],q.y-a[2])-Math.hypot(q.x-b[1],q.y-b[2]));
    drag.side.value=candidates[0][0];drag.offset.value=String(Math.round(candidates[0][3]*1000)/10);redraw();
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"])svg.addEventListener(event,()=>{drag=null;});
  redraw();
  const err=f.querySelector("output"), submit=f.querySelector('[type="submit"]');
  f.onsubmit=async ev=>{
    ev.preventDefault();submit.disabled=true;err.hidden=true;
    try{
      const pins=rows.map(r=>({name:r.name,direction:r.direction.value,anchor:{side:r.side.value,offset:Number(r.offset.value)}}));
      if(await commit(pins))d.close();else throw Error("未保存，请查看底部诊断。");
    }catch(ex){err.textContent=ex.message;err.hidden=false;}
    finally{submit.disabled=false;}
  };
  for(const b of f.querySelectorAll("[data-close],[data-cancel]"))b.onclick=()=>d.close();
  d.append(f);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
  return d;
}
