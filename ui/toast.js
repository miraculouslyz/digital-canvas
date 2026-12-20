const host = () => document.getElementById("toastHost");

export function showToast(message, { tone = "info", actionLabel = "", onAction = null, timeout = 3200 } = {}) {
  const container = host();
  if (!container || !message) return;
  while (container.childElementCount >= 4) container.firstElementChild?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.dataset.tone = tone;
  const dot = document.createElement("span");
  dot.className = "toast-dot";
  const text = document.createElement("span");
  text.textContent = message;
  el.append(dot, text);
  if (actionLabel && onAction) {
    const act = document.createElement("button");
    act.type = "button";
    act.className = "toast-action";
    act.textContent = actionLabel;
    act.onclick = () => {
      el.remove();
      onAction();
    };
    el.append(act);
  }
  container.append(el);
  const timer = setTimeout(() => el.remove(), timeout);
  el.addEventListener("pointerenter", () => clearTimeout(timer), { once: true });
  el.addEventListener("pointerleave", () => setTimeout(() => el.remove(), 1200), { once: true });
}

let activeModalResolve = null;

function openModal({ title, message, mode = "confirm", defaultValue = "", placeholder = "", okText = "确定", cancelText = "取消", danger = false }) {
  const dlg = document.getElementById("modalPromptDialog");
  const titleEl = document.getElementById("modalPromptTitle");
  const msgEl = document.getElementById("modalPromptMessage");
  const inputEl = document.getElementById("modalPromptInput");
  const cancelBtn = document.getElementById("modalPromptCancel");
  const okBtn = document.getElementById("modalPromptOk");
  const form = document.getElementById("modalPromptForm");

  if (activeModalResolve) {
    activeModalResolve(mode === "prompt" ? null : false);
    activeModalResolve = null;
  }

  titleEl.textContent = title;
  msgEl.textContent = message;
  msgEl.hidden = !message;
  inputEl.hidden = mode !== "prompt";
  inputEl.required = mode === "prompt";
  inputEl.value = defaultValue;
  inputEl.placeholder = placeholder;
  cancelBtn.hidden = mode === "alert";
  cancelBtn.textContent = cancelText;
  okBtn.textContent = okText;
  okBtn.classList.toggle("primary", !danger);
  okBtn.style.background = danger ? "var(--danger)" : "";
  okBtn.style.color = danger ? "#fff" : "";

  return new Promise(resolve => {
    activeModalResolve = resolve;
    const finish = val => {
      form.onsubmit = null;
      cancelBtn.onclick = null;
      dlg.oncancel = null;
      if (dlg.open) dlg.close();
      if (activeModalResolve === resolve) activeModalResolve = null;
      resolve(val);
    };
    form.onsubmit = e => {
      e.preventDefault();
      finish(mode === "prompt" ? inputEl.value : true);
    };
    cancelBtn.onclick = () => finish(mode === "prompt" ? null : false);
    dlg.oncancel = e => {
      e.preventDefault();
      finish(mode === "prompt" ? null : false);
    };
    dlg.showModal();
    if (mode === "prompt") {
      inputEl.focus();
      inputEl.select();
    } else {
      okBtn.focus();
    }
  });
}

export function uiConfirm(message, { title = "确认操作", okText = "确认", cancelText = "取消", danger = false } = {}) {
  return openModal({ title, message, mode: "confirm", okText, cancelText, danger });
}

export function uiPrompt(message, defaultValue = "", { title = "输入名称", placeholder = "", okText = "确定" } = {}) {
  return openModal({ title, message, mode: "prompt", defaultValue, placeholder, okText });
}

export function uiAlert(message, { title = "提示", okText = "知道了" } = {}) {
  return openModal({ title, message, mode: "alert", okText });
}
