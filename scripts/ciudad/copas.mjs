// Fotografía dos árboles del visor de costado y los guarda como imagen para la arboleda lejana (public/ciudad/copas.webp).
// Uso, desde la raíz del repo: node scripts/ciudad/copas.mjs
import {createServer} from 'vite';
import {chromium} from 'playwright';
import sharp from 'sharp';
const s=await createServer({root:process.cwd(),server:{port:5203},logLevel:'warn'});await s.listen();
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage();p.on('pageerror',e=>console.log(e.message));
await p.goto('http://localhost:5203/?view=comparar');
const url=await p.evaluate(async()=>{
 const T=await import('/node_modules/.vite/deps/three.js').catch(()=>import('three'));
 const A=await import('/src/three/util/arboles.ts');const F=await import('/src/three/util/fotos.ts');
 const mats=[A.materialFollaje('verde'),A.materialFollaje('oscuro')],c=A.materialCorteza();await F.fotosListas();
 const r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});r.setClearColor(0,0);r.setSize(1024,1024);r.setPixelRatio(1);
 const cv=document.createElement('canvas');cv.width=2048;cv.height=1024;const x=cv.getContext('2d');const info=[];
 for(let k=0;k<2;k++){const s=new T.Scene();const g=A.geoArbol(k?'oscuro':'verde',k?3:1);s.add(new T.Mesh(g.tronco,c));for(let v=0;v<3;v++){const q=new T.Mesh(g.hojas,mats[k]);q.rotation.y=v*2.1;q.scale.setScalar(1-v*.07);q.position.y=v*.3;s.add(q)}
 s.add(new T.HemisphereLight('#ffffff','#8a9070',2.6));const l=new T.DirectionalLight('#fff',1.2);l.position.set(2,6,4);s.add(l);
 const bb=new T.Box3().setFromObject(s);info.push(bb.min.toArray(),bb.max.toArray());const h=bb.max.y*1.02,w=Math.max(bb.max.x,-bb.min.x,h/2);
 const cam=new T.OrthographicCamera(-h/2*1.0,h/2,h,0,.1,100);if(w>h/2)Object.assign(cam,{left:-w,right:w,top:2*w,bottom:0});cam.updateProjectionMatrix();cam.position.z=50;r.render(s,cam);x.drawImage(r.domElement,k*1024,0);info.push(w,h)}
 return [cv.toDataURL('image/png'),JSON.stringify(info)]});
console.log(url[1]);
// Lo transparente lleva el color promedio de la copa (si no, de lejos se ve negra al achicarse la imagen) y la silueta se engorda apenas.
const W=1024,H=512;
const {data}=await sharp(Buffer.from(url[0].split(',')[1],'base64')).ensureAlpha().resize(W,H).raw().toBuffer({resolveWithObject:true});
const out=Buffer.alloc(W*H*4),R=4;
for(let k=0;k<2;k++){
 const c=[0,0,0];let n=0;
 for(let y=0;y<H;y++)for(let x=k*512;x<k*512+512;x++){const i=(y*W+x)*4;if(data[i+3]>200){n++;for(let j=0;j<3;j++)c[j]+=data[i+j]}}
 for(let y=0;y<H;y++)for(let x=k*512;x<k*512+512;x++){const i=(y*W+x)*4,a=data[i+3]/255;
  let suma=0,peso=0;
  for(let v=-R;v<=R;v++)for(let u=-R;u<=R;u++){const yy=y+v,xx=x+u;if(yy<0||yy>=H||xx<k*512||xx>=k*512+512)continue;peso++;suma+=data[(yy*W+xx)*4+3]}
  const vecinos=suma/peso;
  for(let j=0;j<3;j++)out[i+j]=Math.min(255,1.2*(data[i+j]*(a>.78?1:0)+(a>.78?0:1)*c[j]/n));
  out[i+3]=Math.max(data[i+3],Math.min(255,Math.max(0,(vecinos-95)*2.4)));}
}
await sharp(out,{raw:{width:W,height:H,channels:4}}).webp({quality:82,alphaQuality:85,exact:true}).toFile('public/ciudad/copas.webp');
await b.close();await s.close();process.exit(0)
