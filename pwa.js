// pwa.js
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js");
    } catch (e) {
      // sem drama
      console.warn("SW register failed", e);
    }
  });
}