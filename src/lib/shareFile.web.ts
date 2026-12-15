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

/** Downloads a data: or blob: URL. */
export async function shareUri(uri: string, name: string, _mime: string, _title?: string) {
  download(uri, name);
}
