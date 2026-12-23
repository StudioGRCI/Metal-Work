/**
 * Dos planos escaneados, con un dibujo inventado: el papel pasado por el escáner
 * a blanco y negro (CCITT G4) y el mismo en JPEG 2000. pdf.js los abre solo con
 * los `.wasm` de `pdfjs-dist/wasm`; sin ellos la hoja sale en blanco. Aparte, una
 * hoja sin nada.
 */
const archivo = (name, lineas) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(lineas.join(''), 'base64') })

export const ESCANEADO_EN_BLANCO_Y_NEGRO = archivo('plano escaneado.pdf', [
  'JVBERi0xLjUKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iag',
  'o8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL01lZGlhQm94WzAgMCA4NDIgNTk1XS9SZXNvdXJjZXM8PC9YT2JqZWN0PDwvRSA1IDAgUj4+Pj4vQ29udGVudHMgNCAwIFI+PgplbmRvYmoKNCAwIG9i',
  'ago8PC9MZW5ndGggMjg+PnN0cmVhbQpxIDg0MiAwIDAgNTk1IDAgMCBjbSAvRSBEbyBRCmVuZHN0cmVhbQplbmRvYmoKNSAwIG9iago8PC9UeXBlL1hPYmplY3QvU3VidHlwZS9JbWFnZS9XaWR0aC',
  'A4NDAvSGVpZ2h0IDU5NC9Db2xvclNwYWNlL0RldmljZUdyYXkvQml0c1BlckNvbXBvbmVudCAxL0ZpbHRlci9DQ0lUVEZheERlY29kZS9EZWNvZGVQYXJtczw8L0sgLTEvQ29sdW1ucyA4NDAvUm93',
  'cyA1OTQvQmxhY2tJczEgdHJ1ZT4+L0xlbmd0aCA5ODA+PnN0cmVhbQomoE0X//////kNDNG//+bAmAX///////////////////////////////////////////////////////////////////////',
  '////////////////////////////////////////////////////////////////////////////////////+QPBqNxb///////54DQDH/////////////////////////////////////////////',
  '////////////////////////////////////////////8iSCf///////////PBkBf/////////////////////////////////////////////////////////////////////////////////////',
  '//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////',
  '/////////////////////////////5A9hkDwUB+QPYf/kDw3LkDwwX8geG5f/wQMED8ED/8EDBA/BA//CDCD8IP/wgwg/CD/9GoK0agr9GoK//CIYbAwiGGwPwiGGwP/0EG0EG/QQb/9AgbQIG/QIG',
  '//CCDDCCDD8IIMP/0m0m/Sb/9BBtBBv0EG//SbSb9Jv/6en+n/4pimOKY/6aen/pp6f+mnp/6aen/pp6f8hkAnz4ZufBbs+GQDf6TaTaTf9PT0/62trf9PT0////62trf9PT0////6TaTaTf//////',
  '///62trf9PT0///////////////////////////////9ra2v709PX/////////7aTaTaX///9ra2v709PX///9ra2v709PX9ra2v7aTaTaX///7aTaTaX7aTaTaX9ra2v7aTaTaX7aTaTaX7aTaTaX',
  '9ra2v7aTaTaX7DCTDCTDCX7aTaTaX4YYQQYYQQYYQX7BgkwYJMGCX7DCTDCTDCX4ZqChBmoKEGagoX7FMUxX4YQYQYX4YQYQYX4MEDBAwX4MEDBAwX5DIDaDIHgoDILYLQf4iP////////////////',
  '//////////////////////////////////////////5A2AXb3///82GSBZ///////////////////////////////////////////////////////////////////////////////////////iP//H',
  '//////gAgAgAplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAwOSAwMDAwMCBuIAowMDAwMDAwMDU0IDAwMDAwIG4gCjAwMDAwMDAxMDUgMDAwMDAg',
  'biAKMDAwMDAwMDIxOSAwMDAwMCBuIAowMDAwMDAwMjk0IDAwMDAwIG4gCnRyYWlsZXIKPDwvU2l6ZSA2L1Jvb3QgMSAwIFI+PgpzdGFydHhyZWYKMTQ4OQolJUVPRgo=',
])

export const ESCANEADO_EN_JPEG_2000 = archivo('plano escaneado a color.pdf', [
  'JVBERi0xLjUKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iag',
  'o8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL01lZGlhQm94WzAgMCA4NDIgNTk1XS9SZXNvdXJjZXM8PC9YT2JqZWN0PDwvRSA1IDAgUj4+Pj4vQ29udGVudHMgNCAwIFI+PgplbmRvYmoKNCAwIG9i',
  'ago8PC9MZW5ndGggMjg+PnN0cmVhbQpxIDg0MiAwIDAgNTk1IDAgMCBjbSAvRSBEbyBRCmVuZHN0cmVhbQplbmRvYmoKNSAwIG9iago8PC9UeXBlL1hPYmplY3QvU3VidHlwZS9JbWFnZS9XaWR0aC',
  'A4NDAvSGVpZ2h0IDU5NC9Db2xvclNwYWNlL0RldmljZUdyYXkvQml0c1BlckNvbXBvbmVudCA4L0ZpbHRlci9KUFhEZWNvZGUvTGVuZ3RoIDEyMDc+PnN0cmVhbQoAAAAMalAgIA0KhwoAAAAUZnR5',
  'cGpwMiAAAAAAanAyIAAAAC1qcDJoAAAAFmloZHIAAAJSAAADSAABBwcAAAAAAA9jb2xyAQAAAAAAEQAABGpqcDJj/0//UQApAAAAAANIAAACUgAAAAAAAAAAAAADSAAAAlIAAAAAAAAAAAABBwEB/1',
  'IADAAAAAEABQQEAAD/XAAjQncgdvB28HbAbwBvAG7gZ1BnUGdoUAVQBVBHV9NX01di/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAAD2QAB/5PPj0SAFJurdStR',
  'ocWyz5pprz71xv6gCaugpwlbQch0uC6S5e69194mhZygnRnpQxkDji2Lfbj288AAE4iZRG9/HIjT6kFaxyBPrnZi3EEzmZfO0HEA0m4zWZmZmZmZmZmXKERETflcqqqq5WFGSBqQ+2VDZB0w8KRTkH',
  '4jRyKOZpzDNk3/LuNi/VzuLBbDrcfExh08hH3vIJYSSSNFqApB5annoIc8uM6ezygwT8HemmV8XaAN/uX+nnT0KGI//tWXljpFnZ5+4YHHaAEvfgqHhevaZHTmfROsHFXdpOPvp6yUSQPpYDIMgQBI',
  'VUacMMe1GPajHVTV+4Ntp5AFXNhHcDEN8zxp/Wt/+cS95qYq88QvrkiRWDC3MSg8yIc05sBmJ0e2BkjotgbTg2MfKPdsTFByLwHvitRLBaQiJPNtqxMFiDqXS3bI/Wp17jsjd22tjqBxS3zHOKUKfc',
  'KA2QK+IJ3DhWhENB9eBHpT/3+XcVJ62gLnHswSrx+gn589SjVFqEI5b/lj80DOQkmx69XcKrHzk/p5bjboktXGYEFbyo5oqkHwJ/05m57gHrLjzXeanL4jLm5ubL8Yr8BYsHexTGp8J4BzfOJITjxW',
  '9I4NmsmEHINqaCDLu6Z9RmpifONDgeWZjosTOf5r071oi5Xz4HxSKN/Hab5I0m+1Xv4w9I9VbXToyNFy2vFdZGyS43rEohbSHE2y6S4sXFa57Se97SgDGb/9a2/BGeTRlM67ei3BrJZcFOSRkjc1Vf',
  'KoXam7Rtcve8pdMcCpJphPa9hv6XcqKG/0O1GJ3AcYVsMGiSdObVlQp6p1evd/nVzEY2/Cwnmidf9V6mbRkmwXvxq12+ReGr3tx4Q5DNENsuCqTbt9Htnav5YjCM89/ITS+aCs8+MXxO0z43zvPqOf',
  'UPTv1bObZz7Uajasszi6y3u//0/DICdPiXg4MXOq3+7FJzGALkzIL/95mfaV4PUx8V2Cn0sYgFTd/3/3VLV7rWwnMYB6yf98SxiAesn/fEsYgFTcpOCTtPIlUgr/fvjqAf4hAF4Fsa5uAoa//37YLj',
  'J/ugfmrm4Chr//ftgpF2Ov18yXskr2TVrDxG67ChpmvYDty1Q1d5yMk5xXrV4rwj7eCmpMsjDO1XXS5IXAKGlF9t9pU47t0a/a3dJLYr/EBxbd0kthe0U/8Pn8ZfFR+Mef1g84Jo8/nz7zgEDdgzxf',
  '8eU2vP9zxILcW47go+pA3YMvWv0Ax/9RVtyC3FuO4KPq8A86vAJ/ivAPOrwCf4rwDzq8An+K8A86vAJ/iv/ZCmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmIAowMD',
  'AwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTQgMDAwMDAgbiAKMDAwMDAwMDEwNSAwMDAwMCBuIAowMDAwMDAwMjE5IDAwMDAwIG4gCjAwMDAwMDAyOTQgMDAwMDAgbiAKdHJhaWxlcgo8PC9TaXpl',
  'IDYvUm9vdCAxIDAgUj4+CnN0YXJ0eHJlZgoxNjU2CiUlRU9GCg==',
])

export const HOJA_EN_BLANCO = {
  name: 'hoja en blanco.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%EOF\n',
  ),
}
