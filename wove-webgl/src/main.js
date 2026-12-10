import { createRenderer } from "./webgl.js";
import { createUI } from "./ui.js";
import { createAnimationController } from "./animation.js";

try {
  const renderer = createRenderer(document.getElementById("gl-canvas"));
  const animation = createAnimationController(renderer);
  createUI(animation);
} catch (error) {
  console.error(error);
  const status = document.getElementById("status");
  status.classList.add("is-error");
  status.textContent = "Preview unavailable. Check that WebGL is enabled and open the project with Live Server.";
  document.querySelectorAll(".play-control, #inspect-button").forEach(button => { button.disabled = true; });
}
