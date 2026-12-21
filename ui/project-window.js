// Only app-issued window handles select an independent editor. Malformed handles
// must fail closed, never read or mutate the default --project.
const params = new URLSearchParams(location.search);
const ids = params.getAll("project-window");
const key = ids.length === 0 ? null : ids.length === 1 && /^[0-9a-f]{32}$/.test(ids[0]) ? ids[0] : "invalid";
export const projectFrameURL = () => "/workspace/verdi" + (key === null ? "" : "?project-window=" + key);
export function windowApiPath(path) {
  if (key === "invalid") throw Error("无效的工程窗口地址，请从「新工程窗口」重新打开。");
  return key === null ? path : "/w/" + key + path;
}
