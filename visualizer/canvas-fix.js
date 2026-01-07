// CRITICAL: Force canvas position IMMEDIATELY before anything else
const canvas = document.getElementById('canvas');
if (canvas) {
    canvas.style.position = 'fixed';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.margin = '0';
    canvas.style.padding = '0';
    canvas.style.zIndex = '0';
}
