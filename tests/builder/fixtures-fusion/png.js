/* tiny distinct PNGs for the review 6 scenarios (from the reviewer's png.js) */
const zlib=require("zlib");
function crc(buf){let c,t=crc.t||(crc.t=(()=>{const T=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;T[n]=c>>>0}return T})());c=0xFFFFFFFF;for(const b of buf)c=t[(c^b)&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function chunk(type,data){const l=Buffer.alloc(4);l.writeUInt32BE(data.length);const td=Buffer.concat([Buffer.from(type,"latin1"),data]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c])}
module.exports=(r,g,b)=>{const ih=Buffer.alloc(13);ih.writeUInt32BE(8,0);ih.writeUInt32BE(8,4);ih[8]=8;ih[9]=2;const row=Buffer.concat([Buffer.from([0]),Buffer.concat(Array(8).fill(Buffer.from([r,g,b])))]);const raw=Buffer.concat(Array(8).fill(row));return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ih),chunk("IDAT",zlib.deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]).toString("base64")};
