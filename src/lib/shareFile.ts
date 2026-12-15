import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const UTI: Record<string, string> = {
  'application/json': 'public.json',
  'text/csv': 'public.comma-separated-values-text',
  'image/svg+xml': 'public.svg-image',
  'image/png': 'public.png',
};

/** Writes text to a temporary file and opens the system share sheet. */
export async function shareText(name: string, mime: string, text: string, title?: string) {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: title, UTI: UTI[mime] });
}

/** Shares an existing local file under a friendlier name. */
export async function shareUri(uri: string, name: string, mime: string, title?: string) {
  const dest = new File(Paths.cache, name);
  if (dest.exists) dest.delete();
  await new File(uri).copy(dest);
  await Sharing.shareAsync(dest.uri, { mimeType: mime, dialogTitle: title, UTI: UTI[mime] });
}
