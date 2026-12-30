// Produz arquivos locais nos formatos de publicação sem enviar texto ao servidor.
async function render(title: string, w: number, h: number, art?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não permite criar esta imagem.");
  ctx.fillStyle = "#000038";
  ctx.fillRect(0, 0, w, h);
  if (art) {
    const img = new Image();
    img.src = "data:image/png;base64," + art;
    await img.decode();
    const scale = Math.min(w / img.width, h / img.height);
    ctx.drawImage(
      img,
      (w - img.width * scale) / 2,
      (h - img.height * scale) / 2,
      img.width * scale,
      img.height * scale,
    );
  } else {
    const text = title.trim().replace(/\s+/g, " ");
    if (!text || text.length > 180)
      throw new Error("Use um título de até 180 caracteres para a arte.");
    if (document.fonts) await document.fonts.ready;
    const margin = w * 0.09;
    const lines: string[] = [];
    let size = Math.round(Math.min(w, h) * 0.105);
    for (; size >= 26; size -= 2) {
      ctx.font = "600 " + size + 'px "Source Serif 4", Georgia, serif';
      lines.length = 0;
      for (const word of text.split(" ")) {
        const next = lines.length ? lines[lines.length - 1] + " " + word : word;
        if (lines.length && ctx.measureText(next).width <= w - margin * 2)
          lines[lines.length - 1] = next;
        else lines.push(word);
      }
      if (
        lines.length * size * 1.2 < h * 0.69 &&
        lines.every((l) => ctx.measureText(l).width <= w - margin * 2)
      )
        break;
    }
    if (size < 26) throw new Error("Encurte o título ou separe palavras muito longas.");
    const top = (h - lines.length * size * 1.2) / 2;
    ctx.fillStyle = "#00ffff";
    ctx.fillRect(margin, top - 40, w * 0.09, 7);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    lines.forEach((line, i) => ctx.fillText(line, margin, top + (i + 0.5) * size * 1.2));
  }
  return canvas.toDataURL("image/png").split(",")[1];
}
export async function marketingCards(
  title: string,
  art?: { image_16x9_b64: string; image_9x16_b64: string },
) {
  return {
    i16: await render(title, 1920, 1080, art?.image_16x9_b64),
    i9: await render(title, 1080, 1920, art?.image_9x16_b64),
  };
}
