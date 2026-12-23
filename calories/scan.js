// Barcode scanning from the camera (zxing-wasm, loaded the first time it is needed; Safari has no built-in reader).
let ready = null;
const zxing = () => ready ??= new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = "lib/zxing_reader.js";
  s.onload = () => { ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => new URL("lib/" + f, document.baseURI).href } }); ok(ZXingWASM); };
  s.onerror = () => { ready = null; no(new Error("scanner didn't load")); };
  document.head.append(s);
});

// UPC-E is a shortened UPC-A; the databases list the full number.
export function expandUPCE(t) {
  const m = /^([01])(\d)(\d)(\d)(\d)(\d)(\d)(\d)$/.exec(t);
  if (!m) return t;
  const [, n, a, b, c, d, e, f, check] = m;
  const body = f < 3 ? a + b + f + "0000" + c + d + e : f == 3 ? a + b + c + "00000" + d + e : f == 4 ? a + b + c + d + "00000" + e : a + b + c + d + e + "0000" + f;
  return n + body + check;
}

// Starts the camera in `video` and calls found(code) once. Returns a function that stops it.
export function scan(video, found, fail) {
  let stream = null, stopped = false;
  const stop = () => { stopped = true; stream?.getTracks().forEach(t => t.stop()); };
  (async () => {
    const [z, cam] = await Promise.all([zxing(), navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } }).then(s => stream = s)]);
    if (stopped) return stop();
    video.srcObject = cam;
    await video.play();
    const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true });
    while (!stopped) {
      if (video.videoWidth) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        g.drawImage(video, 0, 0);
        const [hit] = await z.readBarcodes(g.getImageData(0, 0, canvas.width, canvas.height),
          { formats: ["EAN-13", "EAN-8", "UPC-A", "UPC-E"], maxNumberOfSymbols: 1 });
        if (hit?.text && !stopped) { stop(); found(hit.format === "UPC-E" ? expandUPCE(hit.text) : hit.text); return; }
      }
      await new Promise(r => setTimeout(r, 120));
    }
  })().catch(e => { if (!stopped) { stop(); fail(e); } });
  return stop;
}
