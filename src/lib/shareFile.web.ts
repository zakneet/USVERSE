function download(href: string, name: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Downloads text as a file. */
export async function shareText(name: string, mime: string, text: string, _title?: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function dataFile(uri: string, name: string, mime: string): File | null {
  const comma = uri.indexOf(',');
  if (!uri.startsWith('data:') || comma < 0 || !uri.slice(0, comma).endsWith(';base64')) return null;
  const bin = atob(uri.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: mime });
}

/**
 * Phones and tablets get the system share sheet (where "Save image" lives on
 * iPhone); computers download the file. Built synchronously so the share
 * keeps the tap's user activation, which Safari requires.
 */
export async function shareUri(uri: string, name: string, mime: string, title?: string) {
  const file = typeof navigator.canShare === 'function' && matchMedia('(pointer: coarse)').matches ? dataFile(uri, name, mime) : null;
  if (file && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  download(uri, name);
}
