// Header, menu and region behaviour for track-shipment.html (the same as on nigeria.html and uk.html).
function switchRegion(page) {
  sessionStorage.setItem("trineRegion", page === "uk.html" ? "uk" : "nigeria");
  window.location.href = page;
}

// The page serves both regions: arriving from the UK site points every link and contact detail back to it.
const isUk = (new URLSearchParams(location.search).get("region") || sessionStorage.getItem("trineRegion")) === "uk";
sessionStorage.setItem("trineRegion", isUk ? "uk" : "nigeria");
if (isUk) {
  document.querySelectorAll("[data-home]").forEach((a) => {
    a.href = "uk.html" + (a.dataset.home ? "#" + a.dataset.home : "");
  });
  const contact = { address: "West Sussex, RH15 8RZ, United Kingdom", phone: "+44 7919 894 569" };
  Object.keys(contact).forEach((k) => { document.querySelector(`[data-contact="${k}"]`).textContent = contact[k]; });
  document.querySelector('[data-contact="call"]').href = "tel:+447919894569";
  const button = document.getElementById("switcher-btn");
  button.childNodes.forEach((n) => { if (n.nodeType === 3 && n.textContent.trim()) n.textContent = " United Kingdom "; });
  document.getElementById("switcher-flag").alt = "UK flag";
}

const switcherFlagImg = document.getElementById("switcher-flag");
function previewFlag(code) { switcherFlagImg.src = "https://flagcdn.com/20x15/" + code + ".png"; }
function resetFlag() { previewFlag(isUk ? "gb" : "ng"); }
resetFlag();

const switcherMenu = document.getElementById("switcher-menu");
document.getElementById("switcher-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  switcherMenu.classList.toggle("hidden");
});
document.addEventListener("click", () => switcherMenu.classList.add("hidden"));

const drawIcons = () => { if (window.lucide) lucide.createIcons(); };
drawIcons();

const mobileMenu = document.getElementById("mobile-menu");
function setMenu(open) {
  mobileMenu.classList.toggle("open", open);
  document.getElementById("menu-icon").setAttribute("data-lucide", open ? "x" : "menu");
  drawIcons();
}
document.getElementById("menu-btn").addEventListener("click", () => setMenu(!mobileMenu.classList.contains("open")));
document.querySelectorAll(".mobile-link").forEach((a) => a.addEventListener("click", () => setMenu(false)));

window.addEventListener("scroll", () => {
  document.getElementById("navbar").classList.toggle("scrolled", window.scrollY > 40);
});
