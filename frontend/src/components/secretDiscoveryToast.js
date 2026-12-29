const TOAST_ID = "iu-secret-discovery-toast";
const STYLE_ID = "iu-secret-discovery-toast-style";
let hideTimer;

export function showSecretDiscoveryToast() {
  if (typeof document === "undefined") return;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${TOAST_ID}{position:fixed;top:max(24px,env(safe-area-inset-top));left:50%;transform:translateX(-50%) translateY(-12px);z-index:2147483000;width:min(390px,calc(100vw - 32px));box-sizing:border-box;padding:13px 22px;border:1px solid rgba(202,169,91,.78);border-radius:13px;background:rgba(28,22,23,.96);color:#f5e8d1;box-shadow:0 8px 30px rgba(0,0,0,.38),0 0 18px rgba(210,174,99,.17);font:600 18px/1.45 Georgia,'Times New Roman',serif;text-align:center;opacity:0;pointer-events:none;transition:opacity .24s ease,transform .24s ease}
      #${TOAST_ID}.is-visible{opacity:1;transform:translateX(-50%) translateY(0)}
      @media(max-width:600px){#${TOAST_ID}{top:max(14px,env(safe-area-inset-top));padding:11px 16px;font-size:15px;width:min(350px,calc(100vw - 24px))}}
      @media(prefers-reduced-motion:reduce){#${TOAST_ID}{transition:none}}
    `;
    document.head.appendChild(style);
  }
  let toast = document.getElementById(TOAST_ID);
  if (!toast) {
    toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = "Tajemství objeveno a uloženo do tvých odznaků!";
  window.clearTimeout(hideTimer);
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  hideTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 4600);
}
