export function parseYouTubeVideo(input) {
  const value = String(input || '').trim();
  let id = /^[\w-]{11}$/.test(value) ? value : null;
  if (!id) {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
      if (host === 'youtu.be') id = url.pathname.split('/')[1];
      else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        id = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})(?:\/|$)/)?.[1];
      }
    } catch { /* Invalid URLs are reported below. */ }
  }
  if (!id || !/^[\w-]{11}$/.test(id)) throw new Error('Link hoặc Video ID YouTube không hợp lệ!');
  return { id, title: `Video YouTube (${id})`, url: `https://www.youtube.com/watch?v=${id}`,
    thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`, author: 'YouTube' };
}
