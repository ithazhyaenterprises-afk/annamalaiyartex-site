// Product photos for Google, Meta and other price lists: the same file with the mark "made with AI" (IPTC DigitalSourceType) that Google asks for.
// Most photos are made with an AI image tool (Digital Print photos 01 to 62 are real ones); the shop's own pages use /img/ as before.
const XMP = `http://ns.adobe.com/xap/1.0/\0<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
const SEG = (() => { const b = new TextEncoder().encode(XMP), n = b.length + 2, o = new Uint8Array(b.length + 6); o.set([0xff, 0xd8, 0xff, 0xe1, n >> 8, n & 255]); o.set(b, 6); return o; })();
export async function onRequestGet({ request, env, params }) {
  const file = (params.file || []).join('/'); if (!/^(v\/)?[\w-]+\.jpg$/.test(file)) return new Response('Not found', { status: 404 });
  const r = await env.ASSETS.fetch(new URL('/img/' + file, request.url)); if (!r.ok) return new Response('Not found', { status: 404 });
  const b = new Uint8Array(await r.arrayBuffer()); if (b[0] !== 0xff || b[1] !== 0xd8) return new Response('Not found', { status: 404 });
  if (/^digital-([0-5]\d|6[0-2])\.jpg$/.test(file)) return new Response(b, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=604800' } }); // real photos
  const o = new Uint8Array(SEG.length + b.length - 2); o.set(SEG); o.set(b.subarray(2), SEG.length);
  return new Response(o, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=604800' } });
}
