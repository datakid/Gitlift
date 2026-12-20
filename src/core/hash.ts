export async function hash(file: Blob) {
  const buffer = await new Blob([`blob ${file.size}\0`, file]).arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-1', buffer);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}
