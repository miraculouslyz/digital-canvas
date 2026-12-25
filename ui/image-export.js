import { setButtonBusy, flashButtonDone } from "/ui/micro-interactions.js";
// Rasterize a detached export SVG. No project writes, browser storage, remote fonts or services.
const SIZE_LIMIT = 16384, PIXEL_LIMIT = 24 * 1024 * 1024;
export function pngDimensions(w, h, factor) {
  const width = Math.ceil(Number(w)) * factor, height = Math.ceil(Number(h)) * factor;
  if (![2, 3].includes(factor) || ![width, height].every(x => Number.isSafeInteger(x) && x > 0))
    throw new Error("图片尺寸无效。");
  if (Math.max(width, height) > SIZE_LIMIT || width * height > PIXEL_LIMIT)
    throw new Error("原理图超出 PNG 安全尺寸；请改用 2×、打开较小层级或下载 SVG。");
  return {width, height};
}
const clearInk = c => !c || /^(none|transparent|url\()/i.test(c);
const noFillRoles = new Set(["symbol-body","port-outline","module-outline","tag-outline","terminal-mark"]);
const attr = (el, key) => el.getAttribute(key);
const set = (el, key, value) => el.setAttribute(key, value);
function whiteColor(pic, inks) {
  const colors = new Map(Object.values(inks).map(([dark, white]) => [dark.toLowerCase(), white]));
  colors.set("#f1f5fb","#000");
  const fromMono = pic.dataset.monochrome === "on";
  for (const el of pic.querySelectorAll("[fill],[stroke]")) {
    const role = el.dataset.role, pin = el.closest("[data-pin]"), cell = el.closest("[data-cell]");
    for (const key of ["stroke","fill"]) {
      const c = (attr(el,key) || "").trim().toLowerCase();
      if (colors.has(c)) set(el,key,colors.get(c));
      else if (fromMono && /^#(?:000|000000)$/.test(c)) {
        const semantic = el.hasAttribute("data-route") ? "wire" : pin ? (pin.querySelector("rect[data-role=terminal-mark]") ? "output" : "input") :
          cell ? (el.localName === "text" ? "instance" : "outline") : "label";
        set(el,key,inks[semantic][1]);
      }
    }
    if (fromMono && attr(el,"fill")==="none" && noFillRoles.has(role) && el.localName!=="polyline")
      set(el,"fill",inks[role==="port-outline" ? "inputFill" : role==="symbol-body" ? "gate" : "cell"][1]);
  }
}
function monochrome(pic) {
  for (const el of pic.querySelectorAll("[stroke],[fill]")) {
    const role=el.dataset.role, fill=attr(el,"fill"), stroke=attr(el,"stroke");
    if (!clearInk(stroke)) set(el,"stroke",el.localName==="text" && attr(el,"paint-order")==="stroke" ? "#fff" : "#000");
    if (!clearInk(fill)) {
      const white = el.hasAttribute("data-blank") || /bubble/.test(role||"") || (el.closest("[data-picture-legend]") && el.localName==="rect");
      set(el,"fill",white ? "#fff" : noFillRoles.has(role) ? "none" : "#000");
    }
  }
}
export function applyPngPreset(pic, preset, palette) {
  if (!["current","white","mono","transparent"].includes(preset)) throw new Error("未知的图片预设。");
  if (preset==="white") whiteColor(pic,palette);
  if (preset==="mono") monochrome(pic);
  if (preset!=="current") {
    const bg=pic.querySelector("[data-blank]");
    if (bg) set(bg,"fill",preset==="transparent" ? "none" : "#fff");
  }
  return pic;
}
async function rasterize(pic, dims, preset) {
  const image = new Image(), canvas = document.createElement("canvas");
  const svg = new Blob([new XMLSerializer().serializeToString(pic)], {type:"image/svg+xml;charset=utf-8"});
  if (svg.size > 32 * 1024 * 1024) throw new Error("图稿过大，建议下载 SVG。");
  // Digital Canvas already permits data: images via CSP; no blob: exception or remote resource.
  const url = await new Promise((resolve,reject) => {
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error("无法读取 SVG 数据。"));reader.readAsDataURL(svg);
  });
  try {
    await new Promise((resolve,reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("浏览器无法渲染原理图，请改用 SVG。"));
      image.src = url;
    });
    canvas.width=dims.width; canvas.height=dims.height;
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("浏览器无法分配绘图内存，请用较低倍率或下载 SVG。");
    if (preset!=="transparent") {ctx.fillStyle=preset==="current" ? (pic.querySelector("[data-blank]")?.getAttribute("fill") || "#fff") : "#fff";ctx.fillRect(0,0,dims.width,dims.height);}
    ctx.drawImage(image,0,0,dims.width,dims.height);
    return await new Promise((resolve,reject) => canvas.toBlob(b => b ? resolve(b) :
      reject(new Error("PNG 编码失败，请用较低倍率或下载 SVG。")), "image/png"));
  } finally { image.removeAttribute("src"); canvas.width=canvas.height=1; }
}
export function installImageExport({getSvg, getName, palette, close, notify}) {
  const el=id=>document.getElementById(id), copy=el("copyPng"), save=el("downloadPng"), msg=el("pngExportFeedback");
  let busy=false;
  const explain=t=>{msg.hidden=!t;msg.textContent=t;};
  async function act(clipboard) {
    if (busy) return;
    explain("");
    if (clipboard && (!globalThis.isSecureContext || !navigator.clipboard?.write || !globalThis.ClipboardItem ||
      (ClipboardItem.supports && !ClipboardItem.supports("image/png")))) {
      explain("当前浏览器不支持复制 PNG；请使用「下载 PNG」。");return;
    }
    busy=true;copy.disabled=save.disabled=true;
    const trigger=clipboard?copy:save;
    setButtonBusy(trigger,true);
    try {
      const scale=Number(el("pngExportScale").value), preset=el("pngExportPreset").value, pic=getSvg(), name=getName();
      if (!pic) throw new Error("当前没有可导出的电路图，或拖动尚未结束。");
      const dims=pngDimensions(attr(pic,"width"),attr(pic,"height"),scale);
      applyPngPreset(pic,preset,palette);
      const content=rasterize(pic,dims,preset);
      // Promise-valued ClipboardItem keeps clipboard.write within the original user activation.
      if (clipboard) {
        content.catch(()=>{});
        await navigator.clipboard.write([new ClipboardItem({"image/png":content})]);
      } else {
        const url=URL.createObjectURL(await content);
        const link=document.createElement("a");link.href=url;link.download=name+"-"+scale+"x.png";link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      setButtonBusy(trigger,false);flashButtonDone(el("exportMenu"));
      close(true);notify((clipboard?"已复制 PNG":"已下载 PNG")+" · "+dims.width+" × "+dims.height);
    } catch (error) {
      setButtonBusy(trigger,false);
      explain(clipboard && /NotAllowed|SecurityError/.test(error?.name) ? "浏览器未允许写入剪贴板；请允许权限或使用「下载 PNG」。" :
        "PNG 导出失败："+(error?.message||error));
    } finally {busy=false;copy.disabled=save.disabled=false;}
  }
  copy.onclick=()=>act(true);save.onclick=()=>act(false);
  el("pngExportScale").onchange=el("pngExportPreset").onchange=()=>explain("");
}
