// The typography chosen in the form, as style variables
const quote = (f: string) => `'${f === 'Inter' ? 'Inter Variable' : f}','Inter Variable',sans-serif`;
export const lookVars = ({ font, weight, size, head, caps, body }: any, style: string) => {
  // Special Elite only comes in one weight
  const w = weight || (font === 'Special Elite' ? 400 : 700);
  return [
    font && `--display:${quote(font)};--weight:${w};--title:${w};--track:0`,
    !font && weight && `--weight:${weight};--title:${weight}`,
    size && `--scale:${size / 100}`,
    // On a phone the big titles shrink and the small ones grow. The scale is undone: this size is final.
    head && `--h2-pc:${head / 16 / ((size || 100) / 100)}rem;--h2-phone:${(head * (style === 'typewriter' ? 34 / 46 : 22 / 17)) / 16 / ((size || 100) / 100)}rem`,
    caps && '--caps:uppercase',
    body && `--text:${quote(body)}`,
  ].filter(Boolean).join(';');
};
