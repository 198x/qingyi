const article = document.querySelector("article");
const buttons = [...document.querySelectorAll("[data-mode]")];
for (const button of buttons) {
  button.addEventListener("click", () => {
    article.dataset.view = button.dataset.mode;
    for (const option of buttons) option.setAttribute("aria-pressed", String(option === button));
  });
}
const copy = document.querySelector("#copyAddress");
const status = copy.querySelector("[aria-live]");
let timer;
copy.addEventListener("click", async () => {
  const code = copy.querySelector("code");
  clearTimeout(timer);
  try {
    await navigator.clipboard.writeText(code.textContent);
    status.textContent = "已复制";
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = "请手动复制";
  }
  timer = setTimeout(() => { status.textContent = "复制"; }, 3000);
});
function showPrivacy() {
  if (location.hash === "#privacy") document.querySelector("#privacy").open = true;
}
window.addEventListener("hashchange", showPrivacy);
document.querySelector('a[href="#privacy"]').addEventListener("click", () => {
  document.querySelector("#privacy").open = true;
});
showPrivacy();
