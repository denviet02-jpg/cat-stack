(()=>{
'use strict';
const root=document.getElementById('catstack'),stage=root.querySelector('.stage'),screen=stage.querySelector('canvas');
const ctx=screen.getContext('2d',{willReadFrequently:true}),status=root.querySelector('.sr-only');
const overlay=document.createElement('canvas'),fx=overlay.getContext('2d',{willReadFrequently:true});
overlay.setAttribute('aria-hidden','true');overlay.className='effects';stage.appendChild(overlay);
let events=[];
let sw,sh,compact,bx,by;
const ui={};
function rng(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}

// Orthographic camera looking down at a shallow angle. One scene unit equals
// one logical point of the game layout. Matrices store three affine rows.
const pi=Math.PI,sin=Math.sin,cos=Math.cos,abs=Math.abs;
const rootM=[1,0,0,0, 0,1,0,0, 0,0,1,0];
function mul(a,b){
  const m=[];
  for(let i=0;i<12;i+=4)for(let j=0;j<4;j++)
    m.push(a[i]*b[j]+a[i+1]*b[j+4]+a[i+2]*b[j+8]+(j===3?a[i+3]:0));
  return m;
}
function move(a,x,y,z=0){
  const r=a.slice();
  for(let i=0;i<12;i+=4)r[i+3]+=a[i]*x+a[i+1]*y+a[i+2]*z;
  return r;
}
function scale(a,x,y=x,z=x){
  const r=a.slice();for(let i=0;i<12;i+=4){r[i]*=x;r[i+1]*=y;r[i+2]*=z}
  return r;
}
const rx=(a,t)=>mul(a,[1,0,0,0,0,cos(t),-sin(t),0,0,sin(t),cos(t),0]);
const ry=(a,t)=>mul(a,[cos(t),0,sin(t),0,0,1,0,0,-sin(t),0,cos(t),0]);
const rz=(a,t)=>mul(a,[cos(t),-sin(t),0,0,sin(t),cos(t),0,0,0,0,1,0]);
function unit(x,y,z){const r=Math.hypot(x,y,z)||1;return [x/r,y/r,z/r]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function segment(a,b){
  const d=a.map((v,i)=>b[i]-v),len=Math.hypot(...d),u=unit(...d);
  const v=unit(...cross(u,abs(u[2])>.95?[0,1,0]:[0,0,1])),w=cross(u,v);
  return [u[0],v[0],w[0],a[0],u[1],v[1],w[1],a[1],u[2],v[2],w[2],a[2],len];
}
const vert=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 r0;
layout(location=3) in vec4 r1;
layout(location=4) in vec4 r2;
layout(location=5) in vec4 pigment;
layout(location=6) in vec2 detail;
layout(location=7) in vec4 pressed;
uniform ivec4 taken[2];
uniform vec2 gridCorner;
out float nap;
out float contact;
bool packed(ivec2 p){
  if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(8))))return true;
  return (taken[p.y/4][p.y%4] & (1 << p.x))!=0;
}
uniform vec2 resolution,offset;
out vec3 world,local,norm,col;
flat out int material,breed;
flat out float alpha;
void main(){
  mat3 m=transpose(mat3(r0.xyz,r1.xyz,r2.xyz));
  local=position;
  vec3 shaped=local;
  nap=pressed.w;contact=0.;
  vec3 N=normal;
  if(pigment.w==15.){
    vec2 origin=(vec2(r0.w,r1.w-4.75)-gridCorner)/32.;
    vec2 probe=origin+position.xy+pressed.xy+normal.xy*.135;
    float against=packed(ivec2(floor(probe)))?1.:0.;
    float squeeze=detail.y*(.74+.26*against);
    shaped+=squeeze*pressed.xyz;
    N.xy=mix(N.xy,sign(N.xy)*pow(abs(N.xy),vec2(3.)),squeeze*.66);
    contact=against*detail.y*(1.-smoothstep(.02,.5,abs(normal.z)));
  }
  if(pigment.w==14.)shaped.z+=detail.y*pow(max(0.,.175-local.x),2.);
  world=m*shaped+vec3(r0.w,r1.w,r2.w);
  norm=transpose(inverse(m))*N;
  col=pigment.rgb;material=int(pigment.w);breed=int(detail.x);alpha=detail.y;
  vec2 p=vec2(world.x,world.y-.36*world.z);
  gl_Position=vec4((p+offset)/resolution*vec2(2.,-2.)+vec2(-1,1),-(world.z+.36*world.y)/1000.,1.);
}`;
const frag=`#version 300 es
precision highp float;
in vec3 world,local,norm,col;
in float nap;
in float contact;
flat in int material,breed;
flat in float alpha;
uniform sampler2D noiseMap,hudMap,atlas,boardMap;
uniform vec2 resolution;
out vec4 result;
float noise(vec2 p){return texture(noiseMap,p/256.).r;}
float stripe(float x,float width){return 1.-smoothstep(width,width+.11,abs(x));}

vec3 swatch(int index,vec2 uv){
  vec2 offset=vec2(float(index%3),float(index/3));
  return texture(atlas,(offset+clamp(uv,.014,.986))/3.,-.64).rgb;
}
vec3 portrait(vec3 p,vec3 n){
  float yEye=breed==6?.522:(breed<3?.511:.516);
  vec2 uv=vec2(.519,yEye)+p.xy*vec2(.934,.924);
  vec3 c=swatch(breed,uv);
  vec2 eyes=vec2(abs(uv.x-.519)-.191,uv.y-yEye);
  float d=length(eyes*vec2(8.55,9.35));
  float eye=(1.-smoothstep(.94,1.15,d))*smoothstep(.12,.22,p.z);
  if(eye>.001){
    float close=1.-alpha;
    float edge=eyes.y+.012-2.65*eyes.x*eyes.x;
    float lid=smoothstep(1.-1.11*close,1.14-1.11*close,abs(edge)*9.+abs(eyes.x)*3.);
    vec3 upper=swatch(breed,uv+vec2(0.,-.132));
    vec3 lower=swatch(breed,uv+vec2(0.,.132));
    vec3 lashes=mix(upper,lower,smoothstep(-.01,.01,edge));
    lashes*=.19+.81*smoothstep(.004,.014,abs(edge));
    vec2 h=eyes-vec2(.024,.009*n.y-.037);
    float gleam=.49*exp(-dot(h,h)*3700.);
    c=mix(c*(1.+.12*eye)+gleam,lashes,eye*lid*smoothstep(.0,.34,close));
  }
  float front=smoothstep(-.08,.145,p.z);
  return mix(col,c,front);
}
vec3 coatTex(vec3 p){
  vec2 uv=.5-.46*cos(3.14159*(p.xy*vec2(.82,.73)+vec2(.59,.35)+vec2(p.z*.07)));
  float fluff=swatch(8,uv).r;
  float tab=swatch(7,uv).g;
  vec3 c=col;
  float spot=sin(3.8*p.x+1.5*sin(3.*p.y))+.58*cos(5.*p.y+1.3*p.z)+(fluff-.8);
  if(breed==4){
    c=mix(vec3(.992,.944,.872),vec3(.82,.43,.15),smoothstep(.045,.22,spot));
    c=mix(c,vec3(.19,.15,.145),smoothstep(.49,.78,-spot));
  }else if(breed==3){
    c=mix(vec3(.27,.17,.115),col,smoothstep(.08,.63,p.z));
  }else if(breed!=5&&breed!=2){
    float stripe=sin(12.*p.x+5.4*p.y+3.*p.z+sin(4.*p.y+.42*sin(p.x*5.))+tab*1.8);
    float mark=smoothstep(.24,.95,stripe)*.29;
    c*=.91+.81*(tab-.40)-mark;
    c+=vec3(.13,.107,.086)*(1.-smoothstep(.26,.59,p.z));
  }
  return c*(.70+.38*fluff+.18*(tab-.5));
}
vec3 pattern(vec3 p,float f,bool head){
  vec3 base=col, milk=vec3(1.,.946,.84);
  float x=abs(p.x),y=p.y;
  vec3 dark=base*vec3(.53,.41,.34);
  if(breed==1||breed==5)dark=base*.4;
  float wave=sin(8.*p.x+3.*p.y+sin(p.y*5.))+cos(5.*p.y);
  float spot=sin(p.x*3.6+p.y*1.8)+.47*cos(p.y*5.1+p.z*2.)+.2*wave;
  if(breed==4){
    base=mix(milk,vec3(.91,.51,.22),smoothstep(.02,.22,spot));
    base=mix(base,vec3(.23,.19,.17),smoothstep(.48,.7,-spot));
  } else if(breed==3){
    float point=head?length(vec2(p.x*.80,p.y-.07)):p.z;
    base=mix(vec3(.29,.195,.163),base,smoothstep(.27,.90,point));
  } else if(breed!=5&&breed!=2){
    float markings;
    if(head){
      float top=stripe(x-.05-.06*sin(6.*y),.045)*smoothstep(.18,.54,-y);
      top+=stripe(x-.22+.17*(y+.45),.055)*smoothstep(.24,.65,-y);
      top+=stripe(x-.47+.25*(y+.4),.05)*smoothstep(.37,.65,-y);
      float cheeks=(stripe(y-.17+.32*(x-.65),.025)+stripe(y-.36+.35*(x-.67),.03))*smoothstep(.49,.83,x);
      markings=min(1.,top+cheeks);
    }else{
      float a=sin(10.5*p.x+7.0*p.y+sin(3.7*p.y)+3.5*p.z+.51*wave);
      markings=smoothstep(.26,.94,a)*smoothstep(.03,.55,p.z+.23*wave);
    }
    base=mix(base,dark,markings*.76);
  }
  if(head&&breed!=3){
    float v=.06+.68*y+.045*wave-x;
    float mask=smoothstep(-.06,.025,v+(breed==5?.06:0.));
    if(breed==2)mask*=.18;
    base=mix(base,milk,mask);
    base*=1.-.21*exp(-22.*pow(length(vec2(x-.405,y+.015)),2.));
  }
  return base*(.84+.31*f);
}
void main(){
  if(material==16){result=texelFetch(boardMap,ivec2(gl_FragCoord.xy),0);return;}
  if(material==10){result=texture(hudMap,local.xy*.5+.5);return;}
  if(material==7){
    float a=alpha*pow(max(0.,1.-dot(local.xy,local.xy)),2.);
    result=vec4(col,a);return;
  }
  if(material==9){result=vec4(col,1);return;}
  vec3 n=normalize(norm),V=normalize(vec3(0.,.36,1.));
  vec3 L=normalize(vec3(-.54,-.65,1.)),H=normalize(L+V);
  vec3 base=col;
  float rough=.03, gloss=18.;
  vec2 p=local.xy;
  if(material==2){
    float fuzz=noise(world.xy*2.);
    base*=.91+.14*fuzz+.024*sin(world.x*5.)*sin(world.y*5.);
  }
  if(material==14){
    float strand=noise(84.*local.xy-38.*local.z);
    float arc=atan(local.y-.035,local.x+.13)+.95*max(0.,-local.x)+strand*.13;
    float rings=smoothstep(.02,.9,sin(arc*8.7));
    float tip=1.-smoothstep(-.58,-.44,local.x);
    vec3 dark=col*vec3(.53,.415,.38);
    if(breed==3||breed==4)dark=vec3(.23,.139,.094);
    if(breed==2||breed==5)rings*=.16;
    if(breed==3)rings=.56;
    if(breed==4)rings=smoothstep(1.4,1.67,arc);
    base=mix(col,dark,max(rings*.73,tip*.94))*(.785+.35*strand);
  }else if(material==11){
    base=portrait(local,n);
    rough=.005;
  }else if(material==12||material==13){
    float side=material==12?-1.:1.;
    vec2 tile=vec2(.50+side*(.288+local.x*.797),.40+local.y*.823);
    vec3 sampleFur=swatch(breed,tile);
    base=mix(col,sampleFur,smoothstep(-.50,.00,n.z));
    rough=.006;
  }else if(material==3||material==4||material==5||material==15){
    vec3 uv=local;
    float angle=atan(uv.y+.11,uv.x+.0001);
    float f=textureLod(noiseMap,vec2(angle*148.,length(uv.xy)*15.)/256.,0.).r*.62+textureLod(noiseMap,(uv.xy+uv.z*.5)*.36,0.).r*.38;
    if(material==3||material==15)base=coatTex(uv+vec3(f-.5)*.035);
    else if(material==4)base=pattern(uv+vec3(f-.5)*.067,f,true);
    else{
      base*=.42+.26*f+.56*swatch(8,uv.xy*.46+.5).r;
    }
    n=normalize(n+vec3(.22*(f-.5),.14*(f-.5),0.));
    rough=.024;
  }
  if(material==6){rough=.36;gloss=68.;}
  float ndl=dot(n,L),v=max(0.,dot(n,V));
  float rim=pow(max(0.,1.-v),3.);
  float fill=max(0.,dot(n,normalize(vec3(.7,.34,.46))));
  vec3 light=vec3(.55,.50,.48)+vec3(.59,.59,.565)*max(0.,ndl)+vec3(.105,.127,.16)*fill;
  light*=.86+.14*smoothstep(-.6,.65,n.z);
  float sheen=rough*pow(max(dot(n,H),0.),gloss);
  vec3 outc=base*light+vec3(1.,.935,.82)*sheen+rim*(.052+.2*max(0.,-n.y));
  if(material==3||material==4||material==5||material==15){
    outc+=vec3(1.,.82,.59)*pow(max(0.,dot(n,normalize(vec3(.53,-.86,.1)))),5.)*.23;
    outc*=.77+.21*smoothstep(-.05,.7,n.z);
  }
  if(material>=11&&material<14){
    outc=base*(.63+.427*light)+.045*rim;
    outc+=vec3(1.,.84,.62)*.15*pow(max(0.,dot(n,normalize(vec3(.32,-.93,.08)))),6.);
  }
  if(material==15||material==3||material==5||material==14){
    // Fine hair flow in the undercoat between the modeled guard hairs.
    vec2 flow=local.xy+vec2(.053*sin(local.y*7.+local.z*3.),.062*cos(local.x*4.+local.z*3.));
    float fibre=textureLod(noiseMap,flow*vec2(.045,.58),.15).r;
    outc*=.917+.166*fibre;
    outc+=vec3(.045,.041,.033)*smoothstep(.55,.87,fibre)*max(0.,1.-v);
  }
  if(material==14){
    outc*=.79+.24*smoothstep(.14,.88,v);
    if(breed==5)outc+=vec3(.056,.05,.058)*v;
  }
  outc*=1.-.27*contact;
  // Warm backlight separates raised fur from the cats below.
  if(material>=11||material==3||material==5)
    outc+=smoothstep(59.,89.,world.z)*vec3(1.,.85,.52)*(.052+.61*rim);
  outc+=nap*(.38*outc+vec3(.085,.08,.065));
  result=vec4(outc,1.);
}`;
function renderer(gl){
  function shader(type,src){
    const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog=gl.createProgram();
  gl.attachShader(prog,shader(gl.VERTEX_SHADER,vert));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,frag));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const dims=gl.getUniformLocation(prog,'resolution'),offset=gl.getUniformLocation(prog,'offset');
  gl.vertexAttrib4f(7,0,0,0,0);
  const taken=gl.getUniformLocation(prog,'taken[0]'),corner=gl.getUniformLocation(prog,'gridCorner');
  const noise=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,noise);
  const rnd=rng(383);
  const tex=Uint8Array.from({length:65536},()=>Math.floor(256*rnd()));
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1i(gl.getUniformLocation(prog,'boardMap'),3);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.uniform1i(gl.getUniformLocation(prog,'hudMap'),1);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(prog,'atlas'),2);
  const furMap=gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D,furMap);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([224,197,169,255]));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.activeTexture(gl.TEXTURE1);
  atlasImage.onload=()=>{
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlasImage);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.activeTexture(gl.TEXTURE1);
    atlasReady=true;
  };
  screen.style.opacity='0';
  const masks=new Int32Array(8);
  const meshes=new Map();
  function mesh(name,v,idx,fit){
    const buffers=[];
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    function buffer(target,arr){
      const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(target,b);
      if(arr)gl.bufferData(target,arr,gl.STATIC_DRAW);return b;
    }
    function attr(i,n,stride,offset,divisor=0){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,stride*4,offset*4);gl.vertexAttribDivisor(i,divisor);
    }
    buffer(gl.ARRAY_BUFFER,new Float32Array(v));attr(0,3,6,0);attr(1,3,6,3);
    if(fit){buffer(gl.ARRAY_BUFFER,new Float32Array(fit));attr(7,4,4,0)}
    const small=v.length/6<65536;
    buffer(gl.ELEMENT_ARRAY_BUFFER,small?new Uint16Array(idx):new Uint32Array(idx));
    const inst=buffer(gl.ARRAY_BUFFER);
    for(let j=0;j<4;j++)attr(j+2,4,18,j*4,1);
    attr(6,2,18,16,1);
    meshes.set(name,{vao,inst,count:idx.length,batch:[],buffers,last:0,hair:name.endsWith('F'),
      kind:small?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT,upload:new Float32Array(0)});
  }
  function flush(){
    if(hudChanged){
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,screen);
    }
    // Keep the pause panel legible even when a jump freezes in front of it.
    const hudZ=phase==='paused'?550:50;
    draw('shade',scale(move(rootM,sw/2,sh/2+.36*hudZ,hudZ),sw/2,sh/2,1),0,10);

    gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
    gl.uniform2f(dims,vw,vh);gl.uniform2f(offset,(vw-sw)*.5,(vh-sh)*.5);
    gl.clearColor(.37,.81,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    masks.fill(0);
    for(const n of grid)masks[n>>3]|=1<<(n&7);
    gl.uniform4iv(taken,masks);
    gl.uniform2f(corner,bx+8,by+8);
    const density=Math.min(1,11/(pile.length+flights.length+2));
    const drawBatch=m=>{
      if(!m.batch.length)return;
      gl.bindVertexArray(m.vao);gl.bindBuffer(gl.ARRAY_BUFFER,m.inst);
      if(m.upload.length<m.batch.length){
        m.upload=new Float32Array(2**Math.ceil(Math.log2(m.batch.length)));
        gl.bufferData(gl.ARRAY_BUFFER,m.upload.byteLength,gl.DYNAMIC_DRAW);
      }
      m.upload.set(m.batch);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,m.upload,0,m.batch.length);
      const count=m.hair?9*Math.floor(m.count*density/9):m.count;
      gl.drawElementsInstanced(gl.TRIANGLES,count,m.kind,0,m.batch.length/18);
      m.batch.length=0;m.last=timestamp;
    };
    gl.disable(gl.DEPTH_TEST);
    draw('board',scale(move(rootM,sw/2,sh/2),vw*.51,vh*.51,1),0,16);
    drawBatch(meshes.get('board'));
    gl.enable(gl.DEPTH_TEST);
    for(const [name,m]of meshes)if(name!=='shade')drawBatch(m);
    gl.enable(gl.BLEND);gl.depthMask(false);drawBatch(meshes.get('shade'));
    gl.depthMask(true);gl.disable(gl.BLEND);
    // Evict unused shape buffers as layouts change on long runs.
    if(meshes.size>65)for(const [name,m]of meshes){
      if(name.startsWith('cat')&&timestamp-m.last>3200){
        gl.deleteVertexArray(m.vao);
        for(const b of m.buffers)gl.deleteBuffer(b);
        meshes.delete(name);
      }
    }
  }
  function background(){
    if(backdrop)return;
    gl.activeTexture(gl.TEXTURE3);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,fixedScene());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.activeTexture(gl.TEXTURE1);
    backdrop=true;
  }
  return {mesh,meshes,flush,background};
}

// Render the same meshes into a software depth buffer when WebGL2 is disabled.
function software(){
  const dst=canvas.getContext('2d'),meshes=new Map();
  let pixel,zbuf,img,W,H,fx,fy,atlasData,still;
  atlasImage.onload=()=>{
    const a=document.createElement('canvas');a.width=a.height=384;
    const c=a.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(atlasImage,0,0,384,384);
    atlasData=c.getImageData(0,0,384,384).data;
    atlasReady=true;
  };
  function mesh(name,v,idx,fit){
    meshes.set(name,{v:new Float32Array(v),fit:fit&&new Float32Array(fit),tris:new Uint32Array(idx),proj:new Float32Array(v.length),batch:[]});
  }
  function fill(v,i,j,k,shadow,textured,blink){
    const x=v[i],y=v[i+1],x1=v[j]-x,y1=v[j+1]-y,x2=v[k]-x,y2=v[k+1]-y;
    const det=x1*y2-x2*y1;
    if(abs(det)<.014)return;
    const x0=Math.max(0,Math.ceil(Math.min(x,v[j],v[k]))),xn=Math.min(W-1,Math.max(x,v[j],v[k]));
    const ya=Math.max(0,Math.ceil(Math.min(y,v[j+1],v[k+1]))),yb=Math.min(H-1,Math.max(y,v[j+1],v[k+1]));
    for(let b=ya;b<=yb;b++)for(let a=x0;a<=xn;a++){
      const s=((a-x)*y2-(b-y)*x2)/det;
      if(s<-.0001||s>1.0001)continue;
      const t=((b-y)*x1-(a-x)*y1)/det,u=1-s-t;
      if(t<-.0001||u<-.0001)continue;
      const z=u*v[i+2]+s*v[j+2]+t*v[k+2],p=b*W+a;
      if(z<zbuf[p])continue;
      if(shadow){
        const r=(u*v[i+3]+s*v[j+3]+t*v[k+3])**2+(u*v[i+4]+s*v[j+4]+t*v[k+4])**2;
        if(r>=1)continue;
        const f=1-shadow*(1-r)**2;
        for(let n=0;n<3;n++)pixel[4*p+n]*=f;
      }else{
        zbuf[p]=z;
        if(textured){
          const tx=Math.round(u*v[i+3]+s*v[j+3]+t*v[k+3]);
          let ty=Math.round(u*v[i+4]+s*v[j+4]+t*v[k+4]);
          let lum=u*v[i+5]+s*v[j+5]+t*v[k+5];
          if(blink){
            const ex=abs((tx%128)-66)-24.3,ey=(ty%128)-65.5;
            if(ex*ex+ey*ey*1.25<233){
              const edge=ey+1.5-.021*ex*ex;
              ty+=edge<0?-17:17;
              if(abs(edge)<1.55)lum*=.23;
            }
          }
          const offset=4*(ty*384+tx);
          for(let n=0;n<3;n++)pixel[4*p+n]=atlasData[offset+n]*lum;
        }else for(let n=0;n<3;n++)pixel[4*p+n]=u*v[i+3+n]+s*v[j+3+n]+t*v[k+3+n];
        pixel[4*p+3]=255;
      }
    }
  }
  function paint({v,fit,tris,proj:q,batch:m}){
    for(let a=0;a<m.length;a+=18){
      const k=m[a+15],id=m[a+16],shadow=k===7?m[a+17]:0;
      const ax=Math.hypot(m[a],m[a+4],m[a+8])**2,ay=Math.hypot(m[a+1],m[a+5],m[a+9])**2,az=Math.hypot(m[a+2],m[a+6],m[a+10])**2;
      for(let j=0;j<v.length;j+=6){
        const off=j/6*4,blend=k===15?m[a+17]:0;
        const x=v[j]+(blend?fit[off]*blend:0),y=v[j+1]+(blend?fit[off+1]*blend:0),z=v[j+2]+(blend?fit[off+2]*blend:0);
        const X=m[a]*x+m[a+1]*y+m[a+2]*z+m[a+3];
        const Y=m[a+4]*x+m[a+5]*y+m[a+6]*z+m[a+7];
        const Z=m[a+8]*x+m[a+9]*y+m[a+10]*z+m[a+11];
        q[j]=X*fx+(W-sw*fx)*.5;q[j+1]=(Y-.36*Z)*fy+(H-sh*fy)*.5;q[j+2]=Z+Y*.36;
        if(shadow){q[j+3]=x;q[j+4]=y;continue}
        const u=v[j+3]/ax,b=v[j+4]/ay,d=v[j+5]/az;
        const nx=m[a]*u+m[a+1]*b+m[a+2]*d,ny=m[a+4]*u+m[a+5]*b+m[a+6]*d,nz=m[a+8]*u+m[a+9]*b+m[a+10]*d;
        const light=k===9?1:.54+.57*Math.max(0,(-.52*nx-.65*ny+nz)/(Math.sqrt(nx*nx+ny*ny+nz*nz)*1.29));
        if(k>=11&&k<=13&&atlasData){
          const ix=k===11?.519+.934*x:.50+(k===12?-1:1)*(.288+x*.797);
          const iy=k===11?(id===6?.522:id<3?.511:.516)+.924*y:.40+.823*y;
          q[j+3]=(id%3)*128+clamp(ix,.015,.985)*127;
          q[j+4]=Math.floor(id/3)*128+clamp(iy,.015,.985)*127;
          q[j+5]=.67+.37*light;
          continue;
        }
        let mark=1,white=false;
        if(k===14&&id!==2&&id!==5)mark=x<-.48?.45:.78+.21*cos(9*Math.atan2(y-.035,x+.13));
        if(k===3||k===4||k===15){
          if(id===4)mark=sin(x*4+y*2)+cos(5*y)>0?1:.36;
          else if(id===3&&k===4)mark=.47+.53*Math.min(1,x*x+y*y);
          else if(id!==2&&id!==5){
            if((k===3||k===15)&&sin(9*x+6*y+sin(4*y))>.41)mark=.61;
            if(k===4&&y<-.28&&cos(x*23)>0)mark=.5;
          }
          white=k===4&&abs(x)<.62*y+.09&&id!==3;
        }
        for(let n=0;n<3;n++)q[j+3+n]=255*light*(fit?1+fit[off+3]*.8:1)*(white?1-n*.06:m[a+12+n]*mark);
      }
      for(let j=0;j<tris.length;j+=3)fill(q,tris[j]*6,tris[j+1]*6,tris[j+2]*6,shadow,k>=11&&k<=13&&atlasData,k===11&&m[a+17]<.5);
    }
    m.length=0;
  }
  function background(){
    if(W!==canvas.width||H!==canvas.height||!backdrop){
      W=canvas.width;H=canvas.height;img=dst.createImageData(W,H);
      zbuf=new Float32Array(W*H);pixel=img.data;
      fx=W/vw;fy=H/vh;zbuf.fill(-Infinity);
      still=fixedScene().getContext('2d').getImageData(0,0,W,H).data;
      pixel.set(still);backdrop=true;
    }else{
      zbuf.fill(-Infinity);pixel.set(still);
    }
  }
  function flush(){
    for(const [name,m]of meshes)if(name!=='shade')paint(m);
    paint(meshes.get('shade'));dst.putImageData(img,0,0);
  }
  return {mesh,meshes,flush,background};
}

const atlasImage=new Image();let atlasReady=false;
const canvas=root.querySelector('.world'),gl=canvas.getContext('webgl2',{alpha:false,antialias:true,failIfMajorPerformanceCaveat:true});
const driver=gl?.getExtension('WEBGL_debug_renderer_info'),lite=!gl;
let backdrop=null,lastHud='',hudChanged=true;
const R=gl?renderer(gl):software();
atlasImage.onerror=()=>{atlasReady=true};
atlasImage.src=catStackAssets.coats;
const colors=new Map();
function draw(name,m,hex,material=0,id=0,opacity=1){
  let rgb=colors.get(hex);
  if(!rgb){rgb=[(hex>>16&255)/255,(hex>>8&255)/255,(hex&255)/255];colors.set(hex,rgb)}
  const batch=R.meshes.get(name).batch;
  batch.push(...m,...rgb,material,id,opacity);
}
function strip(v,i,w,h,f){
  const s=v.length/6;
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++){
    v.push(...f(x/w,y/h,x,y));
    if(x&&y){const a=s+y*(w+1)+x;i.push(a-w-2,a-w-1,a,a-w-2,a,a-1)}
  }
}
function surface(name,w,h,f){
  const v=[],i=[];strip(v,i,w,h,f);R.mesh(name,v,i);
}
function sph(u,v){
  const a=(v-.5)*pi,b=u*2*pi;
  const n=[cos(a)*cos(b),cos(a)*sin(b),sin(a)];
  return [...n,...n];
}
surface('ball',lite?9:16,lite?6:10,sph);surface('tiny',lite?5:8,lite?3:5,sph);
surface('shade',1,1,(u,v)=>[u*2-1,v*2-1,0,0,0,1]);
if(gl)surface('board',1,1,(u,v)=>[u*2-1,v*2-1,0,0,0,1]);
surface('pipe',lite?5:10,1,(u,v)=>[v,cos(u*2*pi),sin(u*2*pi),0,cos(u*2*pi),sin(u*2*pi)]);

// Each lock follows the skin at its root, bends with the coat's grain, and
// tapers to a guard hair. Body hair shares its underlying triangle's fit.
function coatMesh(name,vertices,indices,amount,length,seed,press=null,spine=null){
  const body=!!press,face=name==='skull',tail=name==='brush';
  const v=[],idx=[],fit=[],rnd=rng(seed);
  const count=Math.floor(amount*(lite?.028:.24));
  for(let j=0;j<count;j++){
    const q=Math.floor(rnd()*indices.length/3)*3;
    const a=indices[q]*6,b=indices[q+1]*6,c=indices[q+2]*6;
    let u=rnd(),w=rnd();if(u+w>1){u=1-u;w=1-w}
    const f=i=>vertices[a+i]*(1-u-w)+vertices[b+i]*u+vertices[c+i]*w;
    const P=[f(0),f(1),f(2)],N=unit(f(3),f(4),f(5));
    if(N[2]<-.32)continue;
    if(face&&N[2]>.32&&abs(P[0])<.33&&abs(P[1])<.29)continue;
    let groom;
    if(body){
      const [x,y]=spine;
      groom=[x+.58*N[0],y+.58*N[1],-.55];
    }else if(face)groom=[P[0]*1.35,P[1]+.075,-.52];
    else if(tail)groom=[-P[1]-.03,P[0]+.06,-.13];
    else groom=[P[0],name==='cup'?-.95:1,-.16];
    const proj=groom.reduce((s,n,k)=>s+n*N[k],0);
    const d=unit(...groom.map((x,k)=>x-proj*N[k]+(rnd()-.5)*.38));
    const side=unit(...cross(N,d)),r=rnd(),L=length*(.48+r*r*.91);
    const W=length*(lite?.175:.108)*(.58+.8*rnd());
    const axis=unit(...side.map((s,k)=>s+.35*N[k]));
    const bend=(rnd()-.5)*.48;
    const start=v.length/6;
    const variation=(rnd()-.53)*.35;
    const gradient=press?[0,1,2].map(i=>press[a/6*4+i]*(1-u-w)+press[b/6*4+i]*u+press[c/6*4+i]*w):[0,0,0];
    const edge=body?Math.max(0,1-abs(N[2])*1.6):0;
    function strand(t,sign){
      const h=L*(.91*t-.47*t*t-.065);
      const lum=variation+.48*t-.21;
      for(let k=0;k<3;k++){
        const root=P[k],reach=N[k]*h+L*t*(.89*d[k]+bend*t*axis[k])+W*sign*(1-t)*axis[k];
        v.push(root+reach);
        fit.push(gradient[k]-(k===2?0:edge*.88*reach));
      }
      for(let k=0;k<3;k++)v.push(N[k]+axis[k]*(bend+.12*sign)+d[k]*.18*t);
      fit.push(lum);
    }
    strand(0,-1);strand(0,1);
    if(lite){
      strand(1,0);idx.push(start,start+1,start+2);
    }else{
      strand(.54,-1);strand(.54,1);strand(1,0);
      idx.push(start,start+1,start+2,start+1,start+2,start+3,start+2,start+3,start+4);
    }
  }
  R.mesh(name+'F',v,idx,fit);
}
{
  const v=[],i=[];strip(v,i,28,18,sph);coatMesh('ball',v,i,1310,.153,382);
}

// Profiles for the muzzle, whisker pads, brow ridge and eye sockets.
// Coordinates use the front plane of the skull, with the eyes centered at y=0.
function skull(u,v){
  const lon=(u-.5)*2*pi,lat=(v-.5)*pi;
  const a=sin(lon)*cos(lat),b=sin(lat),c=cos(lon)*cos(lat);
  const g=(x,y,s,t)=>Math.exp(-((abs(a)-x)**2/s+(b-y)**2/t));
  const x=.485*a*(1+.012*g(.8,.12,.4,.1)-.10*Math.max(0,b)**2);
  const y=b*(b>0?.396:.413);
  const z=c*.386+Math.max(0,c)*(
    .164*g(.015,.43,.044,.132)+.128*g(.197,.545,.045,.058)
    +.042*g(.424,-.192,.08,.042)-.037*g(.38,.006,.065,.032)
    +.042*g(.63,.23,.081,.12)+.087*g(0,.789,.12,.044)
  );
  return [x,y,z];
}
function normalAt(fn,u,v){
  const h=.0002;
  const p=fn(u+h,v),q=fn(u-h,v),r=fn(u,v+h),s=fn(u,v-h);
  const n=unit(...cross(p.map((x,i)=>x-q[i]),r.map((x,i)=>x-s[i])));
  return fn===cup?n.map(c=>-c):n;
}
function cup(u,v){
  const angle=(u-.5)*2*pi,x=sin(angle),z=cos(angle);
  const w=.186*(1-v*.67)*Math.sqrt(Math.max(0,1-v**4));
  const depth=(z-.50*Math.pow(Math.max(0,z),4))*.163*(1-.89*v);
  return [x*w+ .076*v,-.419*v-.015*x*(1-v),depth-.042*v+.025];
}
function buildPart(name,fn,wide,tall,count,length){
  const v=[],i=[];
  strip(v,i,wide,tall,(u,v)=>[...fn(u,v),...normalAt(fn,u,Math.min(.9999,Math.max(.0001,v)))]);
  R.mesh(name,v,i);coatMesh(name,v,i,count,length,413);
}
buildPart('skull',skull,lite?24:44,lite?16:32,8900,.084);
buildPart('cup',cup,lite?10:20,lite?6:14,1100,.046);

// Sweep a tapered coat around a curved tail bone. The haunch and tail
// are oriented along the last body segment, even on L-shaped cats.
function tailBone(v){
  const a=-.72+Math.min(1,v*1.34)*3.18;
  const q=Math.max(0,v-.47);
  return [.319*cos(a)-1.38*q*q,.28*sin(a)+.026+.14*q,
    .431+.151*Math.sin(v*pi)+.096*v+.135*v**4];
}
function tailSurface(u,v){
  const p=tailBone(v),q=tailBone(v+.002);
  const tangent=unit(...q.map((e,i)=>e-p[i])),side=unit(...cross(tangent,[0,0,1]));
  const up=cross(tangent,side);
  const r=.116*(1-.26*v)*Math.sqrt(1-v**16);
  return p.map((e,i)=>e+r*(cos(u*2*pi)*side[i]+sin(u*2*pi)*up[i]));
}
buildPart('brush',tailSurface,lite?7:12,lite?16:30,3250,.061);
function roundMesh(w,h,d,q){
  const name='b'+[w,h,d,q].join('/');
  if(R.meshes.has(name))return name;
  const v=[],i=[],dims=[w/2,h/2,d/2],r=Math.min(q,...dims);
  const edge=(n,a)=>{const u=lite?[0,3,4,7][n]:n;return Math.sign(u-3.5)*(a-r+r*Math.max(0,Math.abs(u-3.5)-.5)/3)};
  for(let k=0;k<3;k++)for(const side of [-1,1])strip(v,i,lite?3:7,lite?3:7,(u,b,x,y)=>{
    const j=(k+1)%3,l=(k+2)%3,p=[];
    p[k]=dims[k]*side;p[j]=edge(x,dims[j]);p[l]=edge(y,dims[l]);
    const a=p.map((n,i)=>clamp(n,r-dims[i],dims[i]-r)),n=unit(...a.map((v,j)=>p[j]-v));
    return [...a.map((v,j)=>v+n[j]*r),...n];
  });
  R.mesh(name,v,i);return name;
}
function box(m,x,y,z,w,h,d,r,col,kind=0){
  draw(roundMesh(w,h,d,r),move(m,x,y,z),col,kind);
}
function ball(m,x,y,z,w,h,d,col,kind=0,id=0,small=false){
  draw(small?'tiny':'ball',scale(move(m,x,y,z),w,h,d),col,kind,id);
}
function dot(m,x,y,z,r,col,kind=0){ball(m,x,y,z,r,r,r,col,kind,0,true)}
function shade(m,x,y,z,w,h,a){
  draw('shade',scale(move(m,x,y,z),w,h,1),0x211221,7,0,a);
}
function rod(m,a,b,r,col,k=0){
  const t=segment(a,b),len=t.pop();
  if(len>.00001)draw('pipe',mul(m,scale(t,len,r,r)),col,k);
}
function curve(m,a,b,d,e,r,col,k=0,steps=9,taper=0){
  if(lite)steps=Math.max(2,Math.ceil(steps*.45));
  let prev=a;
  for(let j=1;j<=steps;j++){
    const t=j/steps,s=1-t;
    const q=a.map((v,i)=>v*s*s*s+3*b[i]*s*s*t+3*d[i]*s*t*t+e[i]*t*t*t);
    rod(m,prev,q,r*(1-t*taper),col,k);prev=q;
  }
}
// A single rounded mesh follows the footprint, including corners and wide loaf shapes.
function bodyMesh(p){
  const id='cat'+p.pts.map(pt=>pt.join()).join('/');
  if(R.meshes.has(id))return id;
  const has=(x,y)=>p.pts.some(([a,b])=>x===a&&y===b);
  const spans=p.pts.map(([x,y])=>{
    const r=has(x+1,y),d=has(x,y+1),solid=r&&d&&has(x+1,y+1);
    return {x,y,r,d,solid};
  });
  const [hx,hy]=p.pts[0];
  const [tx,ty]=p.pts.reduce((u,v)=>Math.hypot(v[0]-hx,v[1]-hy)>=Math.hypot(u[0]-hx,u[1]-hy)?v:u);
  const v=[],idx=[],press=[],steps=lite?8:16,w=width(p)*steps,h=height(p)*steps;
  for(const side of [1,-1]){
    const start=v.length/6;
    for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
      const x=i/steps-.5,y=j/steps-.5;
      let dx=0,dy=0,best=999;
      for(const s of spans){
        const u=x-s.x,a=y-s.y;
        const test=(b,c)=>{let d=b*b+c*c;if(d<best){best=d;dx=b;dy=c}};
        test(u,a);
        if(s.r)test(u-clamp(u,0,1),a);
        if(s.d)test(u,a-clamp(a,0,1));
        if(s.solid)test(u-clamp(u,0,1),a-clamp(a,0,1));
      }
      const shoulder=Math.exp(-((x-hx)**2+(y-hy)**2)*1.65);
      const hip=Math.exp(-((x-tx)**2+(y-ty)**2)*1.9);
      const dist=Math.hypot(x-hx,y-hy),len=Math.max(.75,Math.hypot(tx-hx,ty-hy));
      const saddle=Math.sin(Math.PI*Math.min(1,dist/len))**2;
      // Map the same vertices from a rounded cross-section in the tray
      // to a padded superellipse that reaches the edges of the occupied cells.
      const rad=.388+.038*shoulder+.09*hip-.022*saddle;
      const l=Math.hypot(dx,dy),s=Math.max(abs(dx),abs(dy));
      const flat=(dx**6+dy**6)**(1/6);
      const r=Math.min(1,2*s);
      const z=side*Math.sqrt(Math.max(0,1-r*r));
      const free=l>0?r*rad/l:1,snug=flat>0?r*.496/flat:1;
      const a=start+j*(w+1)+i;
      const elev=(.278+.09*hip+.051*shoulder-.042*saddle)*z;
      const cushion=(.302+.051*hip+.043*shoulder)*side*Math.sqrt(Math.max(0,1-r**4));
      v.push(x+dx*(free-1),y+dy*(free-1),.335+elev,...unit(dx*2.05+.22*hip*(x-tx),dy*2.05+.22*hip*(y-ty),z));
      press.push(dx*(snug-free),dy*(snug-free),cushion-elev,0);
      if(i&&j){
        const b=a-w-2;
        for(const tri of [[b,b+1,a],[b,a-1,a]]){
          if(tri.some(k=>v[k*6+2]!==.335))idx.push(...tri);
        }
      }
    }
  }
  R.mesh(id,v,idx,press);
  coatMesh(id,v,idx,2800*p.pts.length,.112,655,press,unit(tx-hx,ty-hy,0));
  return id;
}

// Coat, muzzle, iris and tail markings for ginger, silver, cream, point, calico, tuxedo and brown tabby.
const fur=[
 [0xefae6a,0xffe7bd,0x82bf61,0x9d441d],
 [0xb3aa9f,0xfaf5eb,0x9edc70,0x444553],
 [0xffefd8,0xfffaf1,0x67c6f2,0xe7b885],
 [0xe6cfb8,0x885c50,0x62cfff,0x4b3233],
 [0xf9efe0,0xfff3dd,0xc1ce56,0x392f2a],
 [0x373541,0xfff8e8,0xf9b842,0x1c1c28],
 [0xb9906b,0xffefd4,0xacc452,0x5c3827]
];
// Whiskers stay rigid relative to the skull. Build one instanced mesh per face.
function whiskerMesh(){
  const v=[],idx=[];
  const whisker=(a,b,c,d,r)=>{
    const pos=t=>a.map((x,i)=>x*(1-t)**3+3*b[i]*(1-t)**2*t+3*c[i]*(1-t)*t*t+d[i]*t**3);
    strip(v,idx,lite?3:5,lite?3:7,(u,t)=>{
      const p=pos(t),angle=2*pi*u;
      const n=[0,cos(angle),sin(angle)],w=r*(1-.78*t);
      return [p[0],p[1]+n[1]*w,p[2]+n[2]*w,...n];
    });
  };
  for(const s of [-1,1]){
    for(let i=0;i<5;i+=lite?2:1){
      const a=.20+i*.018;
      whisker([s*(.113+.008*i),a,.43-i*.01],[s*.29,a-.048,.451],[s*.51,a-.055+.061*i,.391],[s*(.722-.059*i),a-.032+i*.087,.229],.0035);
    }
    for(let j=0;j<2;j++)whisker([s*.245,-.134,.308],[s*.31,-.273,.29],[s*.40,-.31,.25],[s*(.462+j*.07),-.35+j*.046,.135],.0026);
  }
  R.mesh('whiskers',v,idx);
}
whiskerMesh();
function face(m,id,t,leap,silly,squint=0){
  const [coat,cream,,dark]=fur[id];
  const blink=Math.max(0,Math.min(1,(cos(1.12*t+.6*sin(t*.27))-.989)*124));
  const open=1-Math.max(squint,blink*blink*(3-2*blink));
  for(const s of [-1,1]){
    const twitch=Math.pow(Math.max(0,cos(t*1.58+s*.83)),24)*sin(t*26);
    const base=scale(rz(move(m,s*.267,-.158,.049),s*(.055+twitch*.22+leap*.14)),s,1,1);
    draw('cup',base,id===3?dark:coat,s<0?12:13,id);
    draw('cupF',base,coat,s<0?12:13,id);
    // The long guard hairs on the inner edge follow the ear when it swivels.
    for(let j=0;j<4;j++){
      const y=-.11-j*.039;
      rod(base,[-.108+j*.022,y,.09],[-.037+j*.022,y-.09,.116],.0029,cream,5);
    }
  }
  draw('skull',m,coat,11,id,open);
  draw('skullF',m,coat,11,id,open);
  draw('whiskers',m,0xfff6df,5);
  if(silly>.40){
    const show=(silly-.4)/.6;
    ball(m,0,.244,.39,.064,.044*show,.045,0x4a2125);
    ball(m,0,.246+.044*show,.437,.042,.054*show,.026,0xe78c91);
  }
}
function paw(m,col,pads){
  ball(m,0,0,0,.124,.116,.11,col,5);
  draw('ballF',scale(m,.124,.116,.11),col,5);
  for(let k=-1.5;k<=1.5;k++){
    ball(m,.054*k,.071-.016*abs(k),.02,.044,.064,.081,col,5,0,true);
    if(pads)ball(m,.054*k,.082-.015*abs(k),.094,.021,.027,.016,0xd58487,0,0,true);
  }
  if(pads)ball(m,0,-.021,.11,.058,.048,.017,0xe99394);
}
function pet(m,p,t,seed,leap=0,joy=0,fit=0,press=0,takeoff=null){
  const [coat,cream]=fur[p.id];
  const time=t*.001+seed*4.18;
  const goofy=Math.pow(Math.max(0,sin(time*1.26)),12);
  const nod=sin(time*2.8),wiggle=sin(time*13)*goofy;
  const [hx,hy]=p.pts[0];
  const base=move(m,hx,hy);
  if(takeoff){
    takeoff.anchor=base;
    const cx=(width(p)-1)*.5,cy=(height(p)-1)*.5;
    const shrink=Math.max(.012,1-takeoff.u);
    m=move(scale(move(m,cx,cy,.33),shrink),-cx,-cy,-.33);
  }
  const isTiny=p.pts.length===1;
  const body=bodyMesh(p),breath=scale(m,1,1,1+.027*nod-.15*press);
  draw(body,breath,coat,15,p.id,fit);
  draw(body+'F',breath,coat,15,p.id,fit);
  if(!isTiny){
    // Curl the tail across the haunch and lift the tip independently.
    const [x,y]=p.pts.reduce((q,s)=>Math.hypot(s[0]-hx,s[1]-hy)>=Math.hypot(q[0]-hx,q[1]-hy)?s:q);
    const near=p.pts.find(([a,b])=>abs(a-x)+abs(b-y)===1)??[hx,hy];
    const angle=Math.atan2(y-near[1],x-near[0]);
    const a=rz(move(m,x,y),angle);
    for(const sign of [-1,1]){
      const hip=rz(move(a,-.083,sign*.174,.365),sign*.18);
      ball(hip,0,0,.036,.334,.239,.278,coat,3,p.id);
      const hock=rz(move(a,-.24,sign*.248,.266),sign*.14);
      ball(hock,0,0,.003,.269,.139,.148,coat,5);
      const toes=rz(move(hock,-.218,.024*sign,.043),1.52);
      paw(scale(toes,.78),cream,false);
    }
    const tail=rx(rz(move(a,0,-.032*fit,.12*fit),.078*sin(time*2.35)),.16*sin(time*2.59)+leap*.43);
    draw('brush',tail,coat,14,p.id,.104*sin(time*2.7)+leap*.44);
    draw('brushF',tail,coat,14,p.id,.104*sin(time*2.7)+leap*.44);
  }
  for(let s of [-1,1]){
    const wave=(s===1?goofy*.19:0)+leap*.09*sin(8*time+s*pi/2);
    const foot=move(base,s*(.24+.26*leap+wave-.014*fit),.59-.24*leap-wave+.01*fit,.63+.46*leap+wave+.045*fit);
    const upper=takeoff?move(m,hx,hy):base;
    ball(upper,s*(.22+.08*leap),.345,.485,.143,.251,.177,coat,5);
    const wrist=rz(foot,-s*(.13+.66*leap));
    if(takeoff)takeoff[s]=wrist;
    else paw(wrist,cream,leap>.35||wave>.18);
  }
  let head=move(base,wiggle*.025,.164+.024*nod+.032*fit,.76+.027*nod+.052*joy-.09*press);
  head=rx(head,-.335+.07*sin(time*1.7)+.13*leap);
  head=ry(head,.187*sin(time*.99)+.072*wiggle);
  head=rz(head,.055*sin(time*1.9)+.157*goofy+.08*wiggle+joy*.16);
  if(takeoff)takeoff.head=scale(head,1.065-.081*fit);
  else face(scale(head,1.065-.081*fit),p.id,time,leap,Math.max(goofy,joy,leap),ease((press-.56)/.41));
}

const scene=rootM;
let vw=0,vh=0;
function panel(g,x,y,w,h,r,fill,edge,line=1){
  g.beginPath();g.roundRect(x,y,w,h,r);
  if(fill){g.fillStyle=Array.isArray(fill)?ramp(g,y,y+h,fill):fill;g.fill()}
  if(edge){g.strokeStyle=edge;g.lineWidth=line;g.stroke()}
}
function oval(g,x,y,w,h,c,a=0){
  g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,a,0,2*pi);g.fill();
}
// Hand-drawn details for the kitten room, cached with the play mat.
function pawMark(g,x,y,size,tilt,color){
  g.save();g.translate(x,y);g.rotate(tilt);g.scale(size,size);
  oval(g,0,.36,.62,.47,color);
  for(let i=-1.5;i<2;i++)oval(g,i*.48,-.7+abs(i)*.24,.196,.31,color,i*.28);
  g.restore();
}
function yarnBall(g,x,y,r,c,angle){
  g.save();g.translate(x,y);g.scale(r,r);g.rotate(angle);
  oval(g,0,.16,1.08,1.04,'#90392536');
  g.lineCap='round';g.strokeStyle=c;g.lineWidth=.09;
  g.stroke(new Path2D('M-.1 .78 C1.9 .9 2.3 -.53 2 .1 S1.4 .65 1.8 .82 S3 .4 3.6 .6'));
  oval(g,0,0,1,1,c);g.clip();
  for(const [a,dy] of [[0,-.85],[1.31,-.9],[-.7,-.18]]){
    g.save();g.rotate(a);
    for(let i=0;i<6;i++){
      const y=dy+i*.18;
      g.beginPath();g.moveTo(-1,y+.31);g.quadraticCurveTo(0,y-.43,1,y+.31);
      for(const [ink,w] of [['#76204377',.23],[c,.18],['#fff6c951',.085]]){
        g.strokeStyle=ink;g.lineWidth=w;g.stroke();
      }
    }
    g.restore();
  }
  const light=g.createRadialGradient(-.24,-.42,.01,0,0,1);
  light.addColorStop(0,'#fffccd55');light.addColorStop(.7,'#ff995500');light.addColorStop(1,'#842b394f');
  g.fillStyle=light;g.fillRect(-1,-1,2,2);g.restore();
}
function room(g){
  const left=(sw-vw)/2,top=(sh-vh)/2;
  g.fillStyle=ramp(g,top,sh-top,['#fff1cf','#ffe4bd','#ffd6a8']);
  g.fillRect(left-1,top-1,vw+2,vh+2);
  g.fillStyle='#dc815417';
  for(let x=Math.floor(left/20)*20;x<sw-left;x+=20)g.fillRect(x,top,10,vh);
  for(let y=Math.floor(top/20)*20;y<sh-top;y+=20)g.fillRect(left,y,vw,10);
  for(let x=-38;x<sw-left+100;x+=102)for(let y=top+18;y<sh-top;y+=105){
    for(const s of [-1,1])pawMark(g,sw/2+s*x,y+(x%43),10,s*.45,'#bb69432b');
  }
  for(const side of [-1,1]){
    const x=sw/2+side*vw/2;
    g.save();g.translate(x,top);g.scale(-side,1);
    const scale=compact?.55:1;
    g.scale(scale,scale);
    for(let i=0;i<7;i++){
      const a=i*.306-.18;
      g.save();g.rotate(a);
      const l=32+9*sin(i*4);
      oval(g,l,1,l,12,'#a6693650');
      oval(g,l,-3,l,11,ramp(g,-14,10,['#a7ce77','#5d9d65','#348275']));
      oval(g,l,-3,l*.92,.8,'#d5e694');g.restore();
    }
    g.restore();
  }
  yarnBall(g,left+6,sh-top-8,compact?25:47,'#ed7865',-.35);
  yarnBall(g,sw-left-8,sh-top-4,compact?27:48,'#3daba4',2.97);
  if(vw>sw+90){
    yarnBall(g,left+24,sh-top-79,32,'#e5a84b',-.72);
    yarnBall(g,sw-left-26,sh-top-76,34,'#e58c9b',2.56);
  }
}
function cushion(g,x,y,w,h,r,colors,thread){
  panel(g,x,y+3,w,h,r,'#9851379c');
  panel(g,x,y,w,h,r,colors,'#743e2c',1.7);
  g.save();g.setLineDash([2.6,2.4]);g.lineCap='round';
  panel(g,x+3.8,y+3.8,w-7.6,h-7.6,r-3,null,thread,1);
  g.restore();
}
function fixedScene(){
  const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;
  const g=c.getContext('2d');g.scale(c.width/vw,c.height/vh);g.translate((vw-sw)/2,(vh-sh)/2);
  room(g);
  g.save();g.translate(bx,by-1);
  panel(g,-2,3,276,277,14,'#7c362051');
  panel(g,-2,1,276,276,14,['#ce7740','#99512b'],'#69391f',1.7);
  panel(g,-2,-2,276,276,14,['#ffe3a0','#efad62','#e69950'],'#88401f',1.7);
  panel(g,0,0,272,272,12,null,'#fff2bc',1.5);
  panel(g,5,5,262,262,8,'#452e25','#b16937',2);
  panel(g,7,7,258,258,6,'#163f49');
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const u=x*T+8.65,v=y*T+8.65;
    panel(g,u,v,T-1.3,T-1.3,3.4,(x+y)%2?['#428380','#357372']:['#377577','#2d686d']);
    panel(g,u+1,v+.6,T-3.3,T-3,3,null,'#97d5b833',1);
  }
  for(const x of [4,268])for(const y of [4,268]){
    oval(g,x,y,3.3,3.3,'#924a2d');oval(g,x,y-.6,2.6,2.6,'#ffcf74');
    oval(g,x-1,y-1.6,1,.7,'#fff5ab',-.5);
  }
  g.restore();
  for(const {x,y,w,h} of slots){
    cushion(g,x+1,y,w-2,h,15,['#fff9df','#ffebc8','#ffd593'],'#bc8052');
    panel(g,x+8,y+8,w-16,h-16,10,['#dea574','#f5c792','#f8cf9c']);
  }
  const [x,y]=bonusPosition();
  panel(g,x-54,y-9,108,18,9,'#fffae3','#d78d59',1.2);
  return c;
}
function bonusPosition(){return compact?[sw/2,slots[0].y+102]:[68,by+262]}
function snack(m,t){
  const a=rz(move(m,0,0,6+.88*sin(t*.003)),.22*sin(t*.0035));
  ball(a,1,0,0,8,5.5,3.7,0xffa413);
  for(const s of [-1,1]){
    const b=rz(move(a,-7,0),s*.78);
    ball(b,-2,0,0,4.7,1.96,1.9,0xff8434);
  }
  dot(a,5,-.7,3.4,1.12,0x381d22);
  for(let i=-1;i<=1;i++)rod(a,[-.4+i,-2,3.6],[-1+i,2,3.6],.32,0xffdd77);
}
// Keep the grip less than one tile above the finger, even for tall shapes.
const carryZ=265,dragThreshold=3;
function heldPose(p,pointer,t){
  const h=height(p),w=width(p),age=t-pointer.grab;
  const size=.84-.045*(1-ease(age/65));
  const margin=T*w*size*.5+3;
  const x=clamp(pointer.x,margin,sw-margin)-bx-8-T/2;
  const y=Math.max(T*h*size/2+9,pointer.y-.64*T)-by-8-T/2;
  const tilt=pointer.sway*Math.exp(-(t-pointer.last)/65);
  return {x,y,size,tilt,z:carryZ,reach:.43+.055*sin(age*.0055)};
}
function carry(m,p,q){
  const a=move(m,q.x,q.y+.36*q.z+3.67*q.size,q.z);
  return move(scale(rz(a,q.tilt),T*q.size),-(width(p)-1)/2,-(height(p)-1)/2);
}
function drawHeldCat(m,p,t){
  const q=heldPose(p,drag,t),a=carry(m,p,q);
  for(const [x,y] of p.pts)shade(a,x+.07,y-.035,-.66,.82,.72,.32);
  pet(a,p,t,selected+5.8,q.reach,1);
  for(const s of [-1,1]){
    const [x,y]=s<0?p.pts[0]:p.pts.at(-1);
    const r=.09+.075*sin(.007*t+2*s);
    const star=rz(move(a,x+s*.57,y+s*.22,.74),.12*sin(t*.005));
    ball(star,0,0,0,r,.026,.023,0xffeb91,9);
    ball(star,0,0,0,.024,r*1.38,.024,0xfffddf,9);
  }
}
// Draw the target under the carried model, so even a tall cat stays intact.
function dragPad(m,x,y,ok,n,t){
  const a=move(m,x,y+.36*53-1,53);
  if(!ok&&grid.has(n)){
    for(const s of [-1,1]){
      box(a,s*14,0,0,2.6,30,2,1,0xff6059,9);
      box(a,0,s*14,0,30,2.6,2,1,0xff6059,9);
      rod(a,[-5,-5*s,3],[5,5*s,3],1.65,0xff5954,9);
    }
    return;
  }
  box(a,0,0,0,30.5,30.5,4,2,ok?0xcfffae:0xffc9af,9);
  box(a,0,0,.6,27.4,27.4,4,2,ok?0x32f09a:0xf46862,9);
  if(!ok){
    for(const s of [-1,1])rod(a,[-6,-6*s,3],[6,6*s,3],1.6,0xfff2ce,9);
  }else if(n===fish){
    snack(move(a,0,0,3),t);
  }else{
    ball(a,0,5,3,5.3,3.8,.3,0x13b57e,9,0,true);
    for(let j=-1.5;j<2;j++)ball(a,j*4,-4.5+abs(j)*2,3,1.65,2.4,.3,0x13b57e,9,0,true);
  }
}
function boardScene(t){
  const m=move(scene,bx+8+T/2,by+8+T/2);
  const pick=aim&&selected>=0?{...tray[selected],x:aim.x,y:aim.y}:null;
  const ok=pick&&fits(pick,pick.x,pick.y);
  const footprint=pick?cells(pick).filter(([x,y])=>x>=0&&y>=0&&x<N&&y<N):[];
  const marked=new Set(footprint.map(([x,y])=>key(x,y)));
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const n=key(x,y),u=x*T,v=y*T;
    let color=null;
    if(n===fish)color=0x51948a;
    if(burst?.cleared.has(n)&&t>=burst.t&&t-burst.t<185)color=0xffce6a;
    if(burst&&t<burst.t&&burst.edges.has(n))color=0x39f395;
    if(marked.has(n)&&drag?.moving){
      dragPad(m,u,v,ok,n,t);
      continue;
    }
    if(marked.has(n))color=ok?0x23df88:0xed645b;
    if(color!==null)box(m,u,v,1.02,T-1.2,T-1.2,3.6,1.7,color,2);
    if(n===fish){
      shade(m,u,v,2.94,15,11,.47);snack(move(m,u,v,3),t);
    }
  }
  for(const [i,p]of pile.entries()){
    const appear=hiddenUntil.get(p);
    if(appear>=t)continue;
    let z=0,tilt=0,joy=0,fit=1,press=0;
    if(burst&&t-burst.t<300&&impactNeighbors.has(p)){
      press=.49*sin(pi*clamp((t-burst.t-30)/230,0,1))**2;
    }
    const petting=events.find(a=>a.petted&&a.p===p&&t-a.t<520);
    if(petting){
      const u=clamp((t-petting.t)/520,0,1);
      joy=sin(pi*u)**2;z+=joy*13;tilt+=.09*sin(2*pi*u)*joy;
    }
    const growth=appear?ease((t-appear)/145):1;
    placeModel(m,p,t,i,z,tilt,joy,fit,press,growth);
  }
  if(drag?.moving)drawHeldCat(m,tray[selected],t);
  if(pick&&!ok&&!drag?.moving){
    for(const [x,y]of footprint){
      const b=move(m,x*T,y*T+40,111);
      for(const s of [-1,1])rod(b,[-6,-6*s,0],[6,6*s,0],1.6,0xff5658,9);
    }
  }
  if(landing&&t-landing.t<430){
    const {p,fish}=landing,u=clamp((t-landing.t)/430,0,1);
    for(let i=0;i<(fish?18:11);i++){
      const theta=i*2.4,r=(12+u*25),s=sin(pi*u)*(fish?1:.74);
      if(s<.01)continue;
      const [x,y]=p.pts[i%p.pts.length];
      const a=rz(move(m,(p.x+x)*T+r*cos(theta),(p.y+y)*T+r*sin(theta),5+4*u*(1-u)*(fish?62:37)),theta+u*4);
      const col=i%3===0?0xffffe6:fish?0xffc12b:0x91ffec;
      ball(a,0,0,0,5*s,s,s,col,9);
      ball(a,0,0,0,s,5*s,s,col,9);
    }
  }
  celebrate(m,t);
}
const poseSeeds=new WeakMap();
const drops=new WeakMap();
// All placements share a descent and a soft impact, even on clearing moves.
function settleCat(m,p,t,launch=null){
  const from=drops.get(p);
  if(!from||(!launch&&t>=from.hit+440))return false;
  const dt=t-from.hit,u=clamp(1+dt/from.duration,0,1);
  const x=(p.x+(width(p)-1)*.5)*T,y=(p.y+(height(p)-1)*.5)*T;
  const squash=sin(pi*ease(dt/146)),bounce=sin(pi*ease((dt-75)/235));
  const rest=sin(pi*ease((dt-263)/160));
  const size=mix(from.size,1,ease(u))+.042*sin(pi*u);
  const q={x:mix(from.x,x,ease(u)),y:mix(from.y,y,u*u*(2-u)),
    z:mix(from.z,3,ease(u))+8*bounce,size,
    tilt:from.tilt*(1-ease(u))+.043*bounce};
  const a=carry(m,p,q),cx=(width(p)-1)/2,cy=(height(p)-1)/2;
  const press=squash+.18*rest,stretch=press-.46*bounce;
  const body=move(scale(move(a,cx,cy),1+.044*stretch,1-.05*stretch,1-.13*stretch),-cx,-cy);
  // Transfer the same skeleton into the launch crouch without a pose cut.
  const blend=launch?ease((launch.elapsed-63)/137):0;
  const pose=blend?blendPose(body,launch.pose,blend):body;
  const reach=(from.reach*(1-ease(u))+.12*bounce)*(1-blend);
  const joy=mix(1-ease((dt-160)/280),launch?.joy??0,blend);
  const fit=mix(ease((dt+53)/135),launch?.fit??1,blend);
  pet(pose,p,t,poseSeed(p),reach,joy,fit,mix(press,launch?.prep??0,blend));
  return true;
}
const poseSeed=p=>poseSeeds.get(p)??(p.x*1.6+p.y*2.6+p.id);
function placeModel(m,p,t,i,z=0,tilt=0,joy=0,fit=1,press=0,growth=1){
  const drop=drops.get(p),contact=drop?ease(1+(t-drop.hit)/drop.duration):1;
  for(const [x,y]of cells(p)){
    shade(m,x*T+1,y*T+3,2.96,T*.75,T*.72,.65*growth*contact/(1+.03*z));
  }
  if(settleCat(m,p,t))return;
  const cx=(width(p)-1)*.5,cy=(height(p)-1)*.5;
  const center=move(m,(p.x+cx)*T,(p.y+cy)*T+4.75,3+z);
  const size=T*Math.max(.015,growth+.075*sin(pi*growth));
  const a=move(scale(rz(center,tilt),size),-cx,-cy);
  pet(a,p,t,poseSeed(p),z/90,joy,fit,press);
}
let impactNeighbors=new WeakSet(),flights=[],landing=null,hiddenUntil=new WeakMap();
function liftCats(pieces,cleared,t,tempo){
  const launches=pieces.filter(p=>cells(p).some(([x,y])=>cleared.has(key(x,y))));
  const launchTime=i=>t+Math.min(i*26,185);
  const fresh=[];
  for(const p of pieces){
    const parts=remaining(p,cleared);
    const order=launches.indexOf(p);
    if(order>=0)for(const q of parts)hiddenUntil.set(q,launchTime(order)+365/tempo);
    fresh.push(...parts);
  }
  launches.forEach((p,i)=>{
    const mx=p.x+(width(p)-1)/2,my=p.y+(height(p)-1)/2;
    const dir=mx===3.5?(i%2?1:-1):Math.sign(mx-3.5);
    flights.push({p,t:launchTime(i),tempo,dir,mx,my,i,spin:i%3===1});
  });
  return fresh;
}

function flyingKitten(m,id,t,leap,i,gather,seed){
  const [coat,cream,,dark]=fur[id],time=t*.001;
  const s=sin(time*13+i*2),twist=sin(2*pi*leap);
  // Hindquarters and chest share a flexible spine. Feet kick on alternate beats.
  const u=gather?.u??1;
  const anchor=gather?blendPose(gather.anchor,m,u):m;
  const spine=ry(rx(scale(anchor,.04+.96*u),-.18+.12*twist),.18*twist);
  ball(spine,0,.26,-.06,.387,.604,.386,coat,3,id);
  ball(spine,0,.28,.114,.304,.487,.249,id===3?coat:cream,5);
  const tail=rz(move(spine,0,.54,-.25),i%2?-.55:.48);
  let prev=[0,0,0];
  for(let j=1;j<=16;j++){
    const u=j/16;
    const end=[(.5+.16*s)*sin(3.3*u),1.13*u,.29*sin(u*4+.15*s)];
    const r=.102-.049*u,col=j===16?cream:j%5<2?dark:coat;
    rod(tail,prev,end,r,col,5);dot(tail,...end,r,col,5);prev=end;
  }
  for(const side of [-1,1]){
    const thigh=rz(move(spine,side*.194,.49,-.02),-side*(.56+side*.26*s));
    ball(thigh,0,.087,.04,.17,.29,.165,coat,3,id);
    const leg=rz(move(thigh,0,.202,.013),side*(.67+side*.3*s));
    ball(leg,0,.098,0,.121,.222,.104,coat,5);
    paw(scale(move(leg,0,.289,.061),1.03),cream,true);
    const shoulder=rz(move(spine,side*.233,.065,.058),-side*(1.13+.25*twist));
    ball(shoulder,0,.1,.065,.138,.246,.146,coat,3,id);
    const arm=rz(move(shoulder,0,.205,.095),-side*(.27+s*.55*side+twist*.32));
    ball(arm,0,.125,.092,.102,.213,.124,coat,5);
    const foot=scale(move(arm,0,.29,.149),1.11);
    const wrist=gather?blendPose(gather[side],foot,u):foot;
    if(gather)rod(scene,[arm[3],arm[7],arm[11]],[wrist[3],wrist[7],wrist[11]],T*.098*sin(pi*u),coat,5);
    paw(wrist,cream,u>.42);
  }
  let head=rx(move(spine,0,-.308,.24),-.23+twist*.16);
  head=rz(head,-.145*twist+.065*s);
  const target=scale(head,.98);
  face(gather?blendPose(gather.head,target,u):target,id,time+seed*4.18,u,mix(1,.58+.34*s,u));
}
function celebrate(m,t){
  flights=flights.filter(f=>(t-f.t)*f.tempo<1600);
  for(const f of flights){
    const {p,mx,my,i,dir}=f;
    const elapsed=(t-f.t)*f.tempo;
    // Curl in before takeoff, keeping the head and wrists on continuous paths.
    const u=clamp((elapsed-173)/1410,0,1);
    const leap=clamp((elapsed-305)/1270,0,1),air=arc(leap);
    const prep=sin(pi*ease((elapsed-45)/285)),middle=abs(mx-3.5)<1.45;
    const unfold=ease((elapsed-202)/256);
    const seed=poseSeed(p);
    const dx=middle?48*sin(leap*pi*1.5):dir*(leap*leap*(vw*.84+86)+leap*19);
    const dy=middle?-leap*leap*(sh+65):leap*(-55-i*6)+leap*leap*103;
    const z=air*(172+(i%3)*31)+leap*52;
    const cx=mx*T+dx,cy=my*T+dy;
    for(const [x,y]of cells(p)){
      shade(m,x*T+1,y*T+3,2.96,T*.75,T*.72,.65*(1-unfold));
    }
    shade(m,cx,cy,2.95,41,22,.45*unfold*(1-air)*(1-leap));
    let a=move(m,cx,cy+4.75,3+z);
    let gather=null;
    if(unfold<1){
      if(unfold>0)gather={u:unfold};
      const crouch=scale(rz(a,.054*sin(elapsed*.027)*prep),T*(1+.04*prep),T*(1-.055*prep),T*(1-.22*prep));
      const pose=move(crouch,p.x-mx,p.y-my),joy=ease(elapsed/200),fit=1-ease((elapsed-134)/200);
      if(elapsed<200&&settleCat(m,p,t,{pose,elapsed,joy,fit,prep}))continue;
      pet(pose,p,t,seed,0,joy,fit,prep,gather);
    }
    if(unfold>0){
      a=rz(a,dir*(air*.56+(f.spin?2*pi*leap:sin(leap*12)*.18)));
      a=rx(a,sin(leap*pi*2)*.26);a=ry(a,sin(leap*pi*2)*.24);
      flyingKitten(scale(a,T*(.86+1.2*air)),p.id,t,leap,i,gather,seed);
    }
    for(let j=0;j<24;j++){
      const v=(u-.085-j%4*.025)*1.32;
      if(v<0||v>=1)continue;
      const b=j*2.395+i,r=20+(j%7)*12;
      const loc=move(m,mx*T+sin(b)*r*v+v*dir*30,my*T+cos(b)*r*v,5+v*(189+j%6*15)-183*v*v);
      const color=[0xffd650,0xff7c88,0x7cfbd5,0xfff4bb][j%4];
      const s=1-v;
      if(j%3===0){
        const a=rz(loc,v*5);
        ball(a,0,0,0,s*8,s*1.6,s*1.4,color,9);
        ball(a,0,0,0,s*1.6,s*8,s*1.4,color,9);
      }else box(scale(ry(rz(loc,b+v*9),v*7),s),0,0,0,4,7,1,.4,color);
    }
  }
}
// One-shot effects and kitten calls. Decode only the clips used in this session.
const samples=catStackAssets.sounds;
const clips=new Map(),playing=new Set();
const pcm=Float32Array.from({length:256},(_,i)=>Math.sign(i-128)*(256**(abs(i-128)/127)-1)/255);
let synth,bus,nextCall=0,lastCall=-1,callIndex=0;
function startSound(){
  if(muted)return;
  try{
    if(!synth){
      synth=new (window.AudioContext||window.webkitAudioContext)();
      bus=synth.createDynamicsCompressor();
      bus.threshold.value=-9;bus.ratio.value=5;bus.knee.value=6;
      bus.connect(synth.destination);
    }
    if(synth.state!=='running')synth.resume().catch(()=>{});
  }catch{}
}
function hush(){
  for(const src of playing)src.stop();
  playing.clear();nextCall=0;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)hush()});
function sound(name,volume=.45,rate=1,delay=0){
  if(!bus||muted||document.hidden||playing.size>=14)return;
  if(!clips.has(name)){
    const raw=atob(samples[name]),buf=synth.createBuffer(1,raw.length,24000);
    const out=buf.getChannelData(0);
    for(let i=0;i<raw.length;i++)out[i]=pcm[raw.charCodeAt(i)];
    clips.set(name,buf);
  }
  const src=synth.createBufferSource(),g=synth.createGain();
  src.buffer=clips.get(name);src.playbackRate.value=rate;
  g.gain.value=volume;src.connect(g);g.connect(bus);
  playing.add(src);
  src.onended=()=>{playing.delete(src);src.disconnect();g.disconnect()};
  src.start(synth.currentTime+delay);
  return src.buffer.duration/rate;
}
function meow(id,delay=0,level=.46){
  if(!bus||muted||synth.currentTime+delay<nextCall)return;
  let voice=([1,3,6,5,4,2,7][id]+3*callIndex++)%8;
  if(voice===lastCall)voice=(voice+1)%8;
  lastCall=voice;
  const duration=sound('m'+voice,level,1.09+(id%4)*.029,delay);
  if(duration)nextCall=synth.currentTime+delay+duration+.06;
}
function reward(p,count,caught,delay=0){
  const tier=Math.min(10,combo+count-1);
  sound('drop',count ? .35 : .52,1.17+.04*(p.id%3),delay);
  if(caught){sound('pop',.29,1.38,delay+.04);sound('pop',.24,1.8,delay+.106)}
  if(count){
    // The same little phrase rises with each clear, then resolves on the tenth.
    const pitch=2**([0,0,0,2,3,4,5,7,8,9,0][tier]/12);
    sound(tier===10?'finale':tier===1?'clear':'combo',.59,pitch,delay);
    const accent=tier===10 ? .455 : .195/pitch;
    if(tier>=3)sound('bell',.23,pitch*.5,delay+accent);
    if(tier>=5)sound('bell',.2,pitch,delay+accent+.092);
    // Match the first paw arriving at the score counter.
    sound('bell',.27,tier===10?1.5:pitch*1.12,delay+.85/clearTempo(tier));
    meow(p.id,delay+(tier===10?.52:.26),.37);
  }else{
    sound('bell',.27,[.5,.63,.75,.844][(moves-1)%4],delay+.016);
    if(caught||moves%2===1)meow(p.id,delay+.096,.36);
  }
  if(phase==='over')sound('bounce',.46,.88,.6);
}
const N=8,T=32,B=N*T;
const shapes=[
 [[0,0],[1,0],[2,0]], [[0,0],[1,0],[1,1]], [[0,0],[0,1],[0,2]],
 [[0,0],[1,0]], [[0,0],[0,1]], [[0,0],[1,0],[0,1],[1,1]],
 [[0,0],[1,0],[2,0],[2,1]], [[0,0],[1,0],[1,1],[2,1]],
 [[0,0],[1,0],[2,0],[3,0]], [[0,1],[1,1],[1,0],[2,0]],
 [[0,0],[1,0],[2,0],[1,1]], [[0,0],[0,1],[0,2],[0,3]],
 [[0,0],[0,1],[1,1],[2,1]], [[0,0],[1,0],[0,1],[1,1],[0,2],[1,2]],
 [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1]], [[0,0],[1,0],[2,0],[3,0],[4,0]],
 [[0,0],[0,1],[0,2],[1,2],[2,2]], [[0,0],[1,0],[0,1],[1,1],[2,0],[2,1],[0,2],[1,2],[2,2]],
 [[0,0]], [[0,0],[1,0],[0,1]], [[0,0],[0,1],[1,1]]
];
const width=p=>1+Math.max(...p.pts.map(a=>a[0]));
const height=p=>1+Math.max(...p.pts.map(a=>a[1]));
const cells=p=>p.pts.map(([x,y])=>[x+p.x,y+p.y]);
const key=(x,y)=>y*N+x;
const random=n=>Math.floor(Math.random()*n);
const cat=(id,shape,x=0,y=0)=>({id,pts:shapes[shape],x,y});
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function ease(value){
  const u=clamp(value,0,1);
  return u*u*(3-2*u);
}
const arc=u=>4*u*(1-u);
const clearTempo=level=>1.5+.022*level;
const mix=(a,b,t)=>a+(b-a)*t;
function blendPose(a,b,u){return a.map((v,j)=>mix(v,b[j],u))}
let pile,tray,grid,playable,fish,score,lines,combo,moves,phase,muted=false,best=0;
let selected=-1,drag=null,aim=null,burst=null,note=null,shake=null,dealTime=-1000;
let slots=[],timestamp=0;
const storage='cat-stack-tray-v1';
function save(){
  const data={best,muted,run:{pile,tray,fish,score,lines,combo,moves,phase}};
  try{
    localStorage.setItem(storage,JSON.stringify(data));
  }catch{}
}
function occupied(pieces){
  const g=new Set();
  for(const p of pieces)for(const [x,y]of cells(p))g.add(key(x,y));
  return g;
}
function fits(p,x,y,g=grid){
  return p.pts.every(([a,b])=>x+a>=0&&x+a<N&&y+b>=0&&y+b<N&&!g.has(key(x+a,y+b)));
}
function firstFit(p,g=grid){
  if(!p)return null;
  for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(fits(p,x,y,g))return {x,y};
  return null;
}
function completed(g){
  const fullRows=[],fullCols=[],cleared=new Set();
  for(let i=0;i<N;i++){
    let row=true,col=true;
    for(let j=0;j<N;j++){
      if(!g.has(key(j,i)))row=false;
      if(!g.has(key(i,j)))col=false;
    }
    if(row)fullRows.push(i);
    if(col)fullCols.push(i);
    for(let j=0;j<N;j++){
      if(row)cleared.add(key(j,i));
      if(col)cleared.add(key(i,j));
    }
  }
  return {cleared,fullRows,fullCols,count:fullRows.length+fullCols.length};
}
// Each surviving connected group becomes a smaller cat without shifting cells.
function remaining(p,cleared){
  const pts=cells(p).filter(([x,y])=>!cleared.has(key(x,y)));
  if(pts.length===p.pts.length)return [p];
  const parts=[];
  while(pts.length){
    const group=[pts.shift()];
    for(const [x,y]of group){
      for(let i=pts.length-1;i>=0;i--){
        const [a,b]=pts[i];
        if(Math.abs(x-a)+Math.abs(y-b)===1)group.push(...pts.splice(i,1));
      }
    }
    const x=Math.min(...group.map(pt=>pt[0])),y=Math.min(...group.map(pt=>pt[1]));
    parts.push({x,y,id:p.id,pts:group.map(([a,b])=>[a-x,b-y])});
  }
  return parts;
}
function deal(){
  // Build one possible sequence on a scratch board, then shuffle the tray.
  // The player can find a different solution or block a later placement.
  const scratch=new Set(grid);
  const colors=fur.map((_,i)=>i);
  const types=shapes.map((_,i)=>i);
  tray=[];
  for(const maxSize of [9,5,3]){
    const id=colors.splice(random(colors.length),1)[0];
    const options=types.filter(i=>shapes[i].length<=maxSize);
    let p,spot;
    while(options.length&&!spot){
      const idx=options.splice(random(options.length),1)[0];
      p=cat(id,idx);
      for(let i=random(4);i>0;i--){
        const h=height(p);p.pts=p.pts.map(([a,b])=>[h-1-b,a]);
      }
      spot=firstFit(p,scratch);
      if(spot)types.splice(types.indexOf(idx),1);
    }
    if(!spot){p=cat(id,18);spot=firstFit(p,scratch)}
    for(const [x,y]of cells({...p,...spot}))scratch.add(key(x,y));
    for(const n of completed(scratch).cleared)scratch.delete(n);
    tray.splice(random(tray.length+1),0,p);
  }
  dealTime=gameTime();
}
function refresh(){
  grid=occupied(pile);
  if(!tray.some(Boolean))deal();
  playable=tray.map(p=>!!firstFit(p));
  if(!playable.some(Boolean))phase='over';
}
function release(){
  selected=-1;drag=aim=null;
}
function start(){
  pile=[cat(4,1,5,0),cat(1,1,0,1),cat(2,3,6,2),cat(3,19,0,4),
        cat(1,0,5,4),cat(6,0,2,6),cat(5,20,6,6)];
  tray=[cat(0,0),cat(2,1),cat(3,2)];
  score=lines=combo=moves=0;fish=key(3,4);phase='play';
  release();note=shake=burst=landing=null;flights=[];events=[];refresh();
}
function restore(data){
  if(!data)return;
  if(Number.isSafeInteger(data.best))best=Math.max(best,data.best);
  muted=data.muted===true;
  const run=data.run;
  const valid=p=>p&&Number.isInteger(p.id)&&!!fur[p.id]&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&
    Array.isArray(p.pts)&&p.pts.length>0&&p.pts.length<=9&&p.pts.every(pt=>Array.isArray(pt)&&pt.length===2&&
    pt.every(n=>Number.isInteger(n)&&n>=0&&n<5))&&fits(p,p.x,p.y,new Set());
  if(!run||!Array.isArray(run.pile)||run.pile.length>64||!run.pile.every(valid)||
      !Array.isArray(run.tray)||run.tray.length!==3||!run.tray.some(Boolean)||
      !run.tray.every(p=>p===null||valid(p))||
      ![run.score,run.lines,run.combo,run.moves,run.fish].every(n=>Number.isSafeInteger(n)&&n>=0)||
      run.fish>=64||occupied(run.pile).has(run.fish))return;
  ({pile,tray,fish,score,lines,combo,moves}=run);
  phase=run.phase==='paused'?'paused':'play';refresh();
}
start();
try{
  restore(JSON.parse(localStorage.getItem(storage)||localStorage.getItem('cats-v1')));
}catch{}
function announce(text){status.textContent=text}
function invalid(i){
  shake={i,t:gameTime()};sound('bounce',.3,.76);
  announce(playable[i]?'That spot is blocked. Try another.':'That cat has no space yet. Try a different cat.');
}
function place(i,x,y,held=null){
  const p=tray[i];
  if(phase!=='play'||!p)return;
  if(!fits(p,x,y)){invalid(i);return}
  const t=gameTime();
  const placed={...p,x,y};poseSeeds.set(placed,i+5.8);pile.push(placed);
  const duration=held?72:85,hit=t+duration;
  const from=held??{x:(x+(width(p)-1)/2)*T,y:(y+(height(p)-1)/2)*T-17,
    z:45,size:.86,tilt:-.055,reach:.35};
  drops.set(placed,{...from,hit,duration});
  const edges=occupied([placed]);
  impactNeighbors=new WeakSet(pile.filter(q=>q!==placed&&cells(q).some(([x,y])=>
    (x>0&&edges.has(key(x-1,y)))||(x<N-1&&edges.has(key(x+1,y)))||edges.has(key(x,y-1))||edges.has(key(x,y+1)))));
  const filled=occupied(pile),caught=filled.has(fish);
  const {cleared,count,fullRows,fullCols}=completed(filled);
  const snackCell=fish;
  const streak=count?combo+1:0;
  const level=count?Math.min(10,streak+count-1):0;
  const tempo=clearTempo(level);
  if(count)pile=liftCats(pile,cleared,hit,tempo);
  else landing={p:placed,t:hit,fish:caught};
  moves++;lines+=count;combo=streak;
  const gain=p.pts.length*10+100*count*count*combo+(caught?50:0);
  score+=gain;best=Math.max(best,score);
  tray[i]=null;release();refresh();
  if(caught){
    const spaces=Array.from({length:64},(_,j)=>j).filter(j=>!grid.has(j)&&j!==fish);
    fish=spaces[random(spaces.length)];
  }
  burst={cleared,edges,t:hit};
  note={t,text:(combo>1?'COMBO X'+combo+' ':count>1?count+' LINES ':caught?'FISH ':'')+'+'+gain};
  const praise=level?cheers[level]:caught?'Yum!':fitsPraise[(moves-1)%fitsPraise.length];
  events.push({t:hit,p:placed,rows:fullRows,cols:fullCols,count,combo,gain,level,tempo,praise,snack:caught?snackCell:null});
  reward(p,count,caught,duration/1000);
  const tally=count?count+(count===1?' line':' lines')+' cleared. '+(combo>1?'Combo ×'+combo+'. ':''):'';
  announce(phase==='over'?'No moves left. Final score '+score:praise+' '+tally+'Score '+score);
  save();
}
function target(id,name,x,y,w,h){
  if(!ui[id]){
    const el=document.createElement('button');
    el.className='hit cursor-interaction';el.dataset.cmd=id;el.type='button';
    el.addEventListener('click',e=>{if(!e.detail)activate(id)});
    stage.appendChild(el);ui[id]=el;
  }
  const el=ui[id];
  if(el.getAttribute('aria-label')!==name)el.setAttribute('aria-label',name);
  const layout=[x,y,w,h,sw,sh].join();
  if(el.dataset.layout===layout)return;
  el.dataset.layout=layout;
  Object.assign(el.style,{left:x/sw*100+'%',top:y/sh*100+'%',width:w/sw*100+'%',height:h/sh*100+'%'});
}

function type(s,x,y,size,fill,border=0,stroke='#663323',bold=900){
  if(!hudChanged)return;
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font=bold+' '+size+'px "Trebuchet MS","Arial Rounded MT Bold",Arial,sans-serif';
  ctx.lineJoin='round';
  if(border){ctx.strokeStyle=stroke;ctx.lineWidth=border;ctx.strokeText(s,x,y)}
  ctx.fillStyle=fill;ctx.fillText(s,x,y);
}
function logo(x,y,size){
  if(!hudChanged)return;
  const g=ctx;g.save();g.translate(x,y);g.scale(size/30,size/30);
  // A tabby with a white muzzle and three little forehead stripes.
  g.save();g.translate(-69,0);g.rotate(-.14);g.lineJoin='round';g.lineCap='round';
  const ink='#663524';
  const path=new Path2D('M-16 -5 Q-19 -22 -14 -18 L-6 -12 Q0 -14 6 -12 L14 -18 Q19 -22 16 -5 C30 23 -30 23 -16 -5Z');
  g.lineWidth=5;g.strokeStyle='#fff7dd';g.stroke(path);g.lineWidth=2.4;g.strokeStyle=ink;g.stroke(path);
  g.fillStyle=ramp(g,-15,12,['#ffcb65','#ee8537']);g.fill(path);
  g.save();g.clip();oval(g,0,10,14,8,'#fff3cf');
  for(let i=-1;i<2;i++)oval(g,i*5,-11,1.45,6-abs(i)*1.7,'#b75925',i*.25);
  g.restore();
  for(const s of [-1,1]){
    g.save();g.scale(s,1);
    g.fillStyle='#ef8180';g.fill(new Path2D('M9 -10 L14 -15 L14 -6Z'));
    oval(g,7,-.3,1.95,2.45,ink);oval(g,7.45,-1.1,.6,.8,'#fff');
    oval(g,11,3,3,1.65,'#ff9b86');
    g.lineWidth=1.2;g.stroke(new Path2D('M0 3 Q1 8 4.2 5 M14 2 L22 0 M14 5 L21 7'));g.restore();
  }
  oval(g,0,2,1.9,1.25,ink);g.restore();
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  g.font='900 29px "Arial Rounded MT Bold","Arial Black",Arial,sans-serif';
  for(const [word,cx,w,col]of [['Cat',-17,49,'#fff8db'],['Stack',53,78,'#ffb654']]){
    g.save();g.translate(cx,1);g.scale(w/g.measureText(word).width,1.08);
    g.rotate(word==='Cat'?-.065:.025);
    for(const [line,dy,color] of [[9,2,'#fff9de'],[6,2,ink],[5,0,ink],[1,0,col]]){
      g.strokeStyle=g.fillStyle=color;g.lineWidth=line;g.strokeText(word,0,dy);g.fillText(word,0,dy);
    }
    g.restore();
  }
  g.restore();
}
const leaf=['#72c7ac','#368b84','#26716e'],peach=['#ffa086','#ed715a','#d45640'];
function utility(id,x,y,size){
  const play=id==='play',g=ctx;
  if(hudChanged){
    g.save();g.translate(x+size/2,y+size/2);g.scale(size/39,size/39);
    cushion(g,-18,-18,36,36,18,play?peach:leaf,'#fff3bdad');
    g.fillStyle=g.strokeStyle='#fff8e2';g.lineCap='round';g.lineWidth=2.3;
    if(play){
      if(phase==='play')for(const s of [-1,1])panel(g,4.3*s-2.4,-7,4.8,14,1.6,'#fff9e4');
      else g.fill(new Path2D('M-5 -9L9 0L-5 9Z'));
    }else{
      g.fill(new Path2D('M-10 -4H-6L0 -9V9L-6 4H-10Z'));
      if(!muted)for(const r of [5,9]){
        g.beginPath();g.arc(-1,0,r,-.91,.91);g.stroke();
      }else g.stroke(new Path2D('M4 -3L10 3M4 3L10 -3'));
    }
    g.restore();
  }
  target(id,play?(phase==='play'?'Pause':phase==='paused'?'Resume':'Play again'):muted?'Enable sound':'Mute sound',x-2,y-2,size+4,size+4);
}
function hud(t){
  const time=compact?by-72:by;
  if(compact){
    logo(98,time-27,28.5);utility('sound',197,time-46,39);utility('play',241,time-46,39);
  }else{
    logo(sw/2,26,33);
    utility('sound',15,time+190,50);utility('play',74,time+190,50);
  }
  if(hudChanged){
    const g=ctx;
    if(compact)cushion(g,9,time+1,270,51,15,['#fffbea','#ffedcf'],'#d09869');
    else cushion(g,11,time,116,174,15,['#fffbea','#ffedcf'],'#d09869');
    ['SCORE','BEST','COMBO'].forEach((name,j)=>{
      const x=compact?55+j*89:69,y=compact?time+17:time+17+j*58;
      const value=String([score,best,'×'+combo][j]);
      if(j){
        if(compact)panel(g,x-45,y-4,1.2,28,1,'#e5b785');
        else panel(g,x-37,y-17,74,1,1,'#e5b785');
      }
      const color=['#23716a','#aa560f','#c54c39'][j];
      g.save();g.translate(x-21,y-.5);g.fillStyle=color;
      if(j===0)pawMark(g,0,0,5.7,-.18,color);
      else if(j===1)g.fill(new Path2D('M-6 -4 L-2 -1 L0 -5 L2 -1 L6 -4 L4 3 H-4Z M-4 4H4V5H-4Z'));
      else g.fill(new Path2D('M-4 1L1 -6H4L1 -1H5L-2 6L-1 1Z'));
      g.restore();
      type(name,x+6,y,9.2,color);
      type(value,x,y+18,Math.min(20,123/value.length),j===2&&combo?'#c54c39':'#593622',.55,j===2&&combo?'#c54c39':'#593622');
    });
  }
  const msg=phase==='over'?'No moves left':phase==='paused'?'Paused':
    drag?.moving||drag?.board?(aim&&fits(tray[selected],aim.x,aim.y)?'Release on green to place':'Find an empty spot'):
    selected>=0?'Tap an empty spot':note&&t-note.t<1000?note.text:
    moves===0?'Drag a cat into the box':moves%6===1?'Tap a cat to pet it':'Fill rows and columns';
  const y=compact?(by+277+slots[0].y)/2:by+294;
  type(msg,sw/2,y,compact?12:13,'#68402a',2.8,'#fff2cf');
  const [tx,ty]=bonusPosition();
  snack(scale(move(scene,tx-41,ty+2),.69),t);
  type('Fish bonus +50',tx+8,ty+.5,10,'#754630');
  if(hudChanged&&phase!=='play'&&(phase!=='over'||!flights.length)){
    const cx=sw/2,cy=by+136;
    panel(ctx,bx+6,by+6,B+4,B+2,5,'#132d32b3');
    cushion(ctx,cx-94,cy-62,188,124,22,['#fff9e8','#ffe2b8'],'#bc8052');
    type(phase==='over'?'No moves left':'Paused',cx,cy-33,21,'#6f3b2b');
    type('Score '+score+'   •   '+lines+(lines===1?' line':' lines'),cx,cy-7,11,'#79432d');
    cushion(ctx,cx-58,cy+9,116,33,16,leaf,'#fffae2ac');
    type(phase==='over'?'Play again':'Resume',cx,cy+26,14,'#fff8dd');
  }
}
function showTray(t){
  for(let i=0;i<3;i++){
    const {x,y,w,h}=slots[i],p=tray[i],chosen=selected===i;
    if(hudChanged&&chosen)panel(ctx,x+3,y+3,w-6,h-7,15,null,'#fff565',4);
    const el=ui[i];
    if(el.hidden===!!p)el.hidden=!p;
    if(el.getAttribute('aria-pressed')!==String(chosen))el.setAttribute('aria-pressed',String(chosen));
    const mid=x+w/2,cy=y+h/2;
    if(!p||drag?.moving&&chosen){
      ball(scene,mid,cy+3,4,8,6,1.5,0xad7549);
      for(let j=0;j<4;j++)dot(scene,mid+(j-1.5)*6,cy-7+abs(j-1.5)*3,4,2.65,0xac734d);
      continue;
    }
    const f=Math.min((w-16)/width(p),(h-18)/height(p),34);
    const back=slots[i].returning;
    if(back&&back.p===p&&!chosen&&t<back.t+145){
      const u=ease((t-back.t)/145),arc=sin(pi*u);
      const q={x:mix(back.x,mid,u),y:mix(back.y,cy+2.2-3.67*f/T,u)-9*arc,
        size:mix(back.size,f/T,u),tilt:back.tilt*(1-u)+.05*arc,z:mix(back.z,5,u)};
      shade(scene,mid,cy+4,4.5,f*(width(p)*.53+.24),f*(height(p)*.53+.24),.69*u);
      pet(carry(scene,p,q),p,t,i+5.8,back.reach*(1-u),1-u);
      continue;
    }
    slots[i].returning=null;
    const error=shake?.i===i?clamp((t-shake.t)/310,0,1):1;
    const shakeX=sin(error*6*pi)*4*(1-error)**2;
    const enter=clamp((t-dealTime-i*23)/235,0,1);
    const lift=1-ease(enter*1.34);
    const bounce=sin(pi*ease((enter-.56)/.44));
    const rise=slots[i].rise=mix(slots[i].rise||0,chosen?1:0,1-Math.exp(-frameStep/47));
    const a=move(scene,mid+shakeX,cy+4,5+lift*42+rise*10-bounce*3);
    shade(scene,mid,cy+4,4.5,f*(width(p)*.53+.24),f*(height(p)*.53+.24),.69-.3*lift);
    const size=f*(1-.37*lift);
    const base=move(scale(a,size*(1+.04*bounce),size*(1-.07*bounce),size),-(width(p)-1)/2,-(height(p)-1)/2);
    pet(base,p,t,i+5.8,lift,rise);
    if(hudChanged&&!playable[i]){
      panel(ctx,x+4,y+4,w-8,h-8,14,'#54343494');
    }
  }
}
// Screen-space highlights share the board's logical units and animation clock.
const candy=['#ffda35','#50ffdf','#ff729d','#95a4ff','#fff5b1'];
const fitsPraise=['Nice!','Sweet!','Snug fit!','Lovely!','So cute!','Great!'];
const cheers=['','Purrfect!','Awesome!','Amazing!','Meowgic!','Fantastic!','Brilliant!','Superstar!','Epic!','Incredible!','Legendary!'];
const sparks=['#5affd5','#ffca24','#ff6499','#4bfff6','#c58aff','#ffb01b','#ff559f','#8df3ff','#ffe033','#fe85ff','#ffe545'];
// Small reusable sprites keep the sparkle pass inexpensive on touch screens.
const gems=['#ffb60d','#ff367b','#12e6ff','#bd5bff','#77ef45'];
const treats=new Map();
const subtle=window.matchMedia('(prefers-reduced-motion: reduce)');
function ramp(g,a,b,colors){
  const grad=g.createLinearGradient(0,a,0,b);
  colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
  return grad;
}
function jewel(shape,x,y,r,c,angle=0,stretch=1){
  if(r<.18)return;
  const key=shape+c;
  let tile=treats.get(key);
  if(!tile){
    tile=document.createElement('canvas');tile.width=tile.height=96;
    const g=tile.getContext('2d',{willReadFrequently:true});
    g.translate(48,48);g.scale(32,32);g.lineJoin='round';g.lineCap='round';
    const spot=(x,y,a,b,col,t=0)=>{
      g.fillStyle=col;g.beginPath();g.ellipse(x,y,a,b,t,0,2*pi);g.fill();
    };
    const glow=g.createRadialGradient(0,0,0,0,0,1.5);
    glow.addColorStop(0,'#fff');glow.addColorStop(.19,c+'df');glow.addColorStop(.52,c+'66');glow.addColorStop(1,c+'00');
    g.fillStyle=glow;g.fillRect(-1.5,-1.5,3,3);
    if(shape==='flare'){
      g.fillStyle='#fff';g.beginPath();g.moveTo(0,-1.34);
      for(let j=0;j<4;j++){g.quadraticCurveTo(.07,-.07,1.34,0);g.rotate(pi/2)}
      g.fill();spot(0,0,.24,.24,'#fff');
    }else{
      const paths={
        heart:'M0 .97 C-2 -.38,-.61 -1.44,0 -.58 C.61 -1.44,2 -.38,0 .97Z',
        star:'M0 -1.05 Q.1 -1.05 .35 -.43 Q1.07 -.42 1 -.26 L.54 .19 Q.76 1 .52 .86 L0 .57 Q-.8 1.05 -.62 .56 L-.54 .19 Q-1.23 -.41 -.89 -.38 L-.35 -.43 Q-.08 -1.1 0 -1.05Z',
        crystal:'M0 -1.14 L.8 -.14 .65 .37 0 1.1 -.65 .37 -.8 -.14Z'
      };
      const p=new Path2D(paths[shape]||'');
      if(shape==='mint'||shape==='sweet'){
        if(shape==='sweet')for(const s of [-1,1]){
          g.save();g.scale(s,1);g.fillStyle=c;g.strokeStyle='#fff3cb';g.lineWidth=.1;
          const wrap=new Path2D('M.36 0L1.14 -.64L1.32 -.24L1.22 0L1.34 .28L1.14 .64Z');
          g.fill(wrap);g.stroke(wrap);g.restore();
        }
        const r=shape==='mint'?.99:.74;
        p.arc(0,0,r,0,pi*2);
      }else if(shape==='paw'){
        p.ellipse(0,.39,.67,.53,0,0,2*pi);
        for(let j=-1.5;j<=1.5;j++){
          const h=-.72+.24*abs(j);
          p.moveTo(.51*j+.22,h);p.ellipse(.51*j,h,.208,.32,j*.26,0,2*pi);
        }
      }else if(shape==='drop')p.ellipse(0,0,.84,.94,0,0,2*pi);
      g.strokeStyle='#632055b3';g.lineWidth=.24;g.stroke(p);
      g.strokeStyle='#fffacf';g.lineWidth=.14;g.stroke(p);
      g.fillStyle=c;g.fill(p);g.clip(p);
      if(shape==='mint'||shape==='sweet'){
        g.save();g.fillStyle='#fff8e5';
        for(let j=0;j<5;j++){
          g.fill(new Path2D('M0 0 Q.63 .02 .8 -.94 L1.2 -.14 Q.4 .24 0 0Z'));
          g.rotate(2*pi/5);
        }
        g.restore();
      }
      g.fillStyle=ramp(g,-1,1,['#ffffffdf','#ffffff32','#ffffff00','#77003a64','#ffe08670']);
      g.fillRect(-1.3,-1.3,2.6,2.6);
      if(shape==='crystal'){
        g.fillStyle='#ffffff85';g.fill(new Path2D('M0 -1.14L-.33 -.15 0 1.1 -.8 -.14Z M.8 -.14L.33 -.15 0 -1.14Z'));
        g.fillStyle='#68135658';g.fill(new Path2D('M0 1.1L.33 -.15 .8 -.14Z'));
      }else{
        spot(0,-.43,.82,.41,'#ffffff48');
        spot(-.35,-.48,.22,.116,'#fff',-.52);
        spot(.36,.41,.19,.07,'#fff9bdce',-.68);
      }
    }
    treats.set(key,tile);
  }
  fx.save();fx.translate(x,y);fx.rotate(angle);fx.scale(stretch,1);
  fx.drawImage(tile,-1.5*r,-1.5*r,3*r,3*r);fx.restore();
}
function glint(x,y,r,c,angle=0){jewel('flare',x,y,r,c==='#fff'?'#ffffff':c,angle)}
function goldStar(x,y,r,a){jewel('star',x,y,r,gems[0],a)}
function heart(x,y,r,a){jewel('heart',x,y,r,gems[1],a)}
function pawPrint(x,y,r,c,a){jewel('paw',x,y,r,c,a)}
// Launch the clear effects only after a placement is committed.
function beam(n,vertical,age,tone,level=1){
  if(age>490)return;
  fx.save();
  fx.translate(bx+8+(vertical?(n+.5)*T:0),by+7+(vertical?0:(n+.5)*T));
  if(vertical)fx.rotate(pi/2);
  fx.globalAlpha=1-ease((age-230)/260);
  // A narrow luminous band stays on the completed line.
  const glow=ramp(fx,-27,27,[tone+'00',tone+'70','#fff9d9ed',tone+'70',tone+'00']);
  fx.fillStyle=glow;fx.fillRect(0,-27,B,54);
  fx.beginPath();fx.roundRect(0,-16,B,32,6);
  fx.strokeStyle=tone+'66';fx.lineWidth=7;fx.stroke();
  fx.strokeStyle=tone;fx.lineWidth=4;fx.stroke();
  fx.setLineDash([6,6]);fx.lineDashOffset=-timestamp*.046;
  fx.strokeStyle='#fffdd4';fx.lineWidth=2.7;fx.stroke();fx.setLineDash([]);
  {
    const k=1-(1-clamp(age/265,0,1))**2;
    fx.translate(B/2,0);
    for(const s of [-1,1]){
      fx.save();fx.scale(s,1);
      const x=4+k*128;
      const fill=fx.createLinearGradient(-2,0,x,0);
      fill.addColorStop(0,tone+'00');fill.addColorStop(.76,tone+'89');fill.addColorStop(1,'#fffac3');
      fx.fillStyle=fill;fx.fillRect(0,-13,x,26);
      for(let j=-2;j<=2;j++){
        fx.strokeStyle=['#ff388d','#ffbc18','#fffdeb','#49ffef','#be6cff'][j+2];
        fx.lineWidth=3.6;fx.beginPath();fx.moveTo(0,j*5);
        fx.bezierCurveTo(.33*x,j*4+sin(age*.025)*8,.76*x,j*4-sin(age*.025)*8,x,0);fx.stroke();
      }
      glint(x,0,21+level,tone,-.2+k);
      goldStar(x,0,12+level*.4,k*5);
      for(let j=-1;j<=1;j+=2){
        const h=j*30*sin(k*pi*.76);
        comet(x*.88,h,27,h*.54,'#fff6ab',3.4);
        glint(x*.88,h,7+level*.4,'#ffce32',k);
      }
      fx.restore();
    }
  }
  fx.restore();
}
// A hand-layered, arched wordmark with a folded satin score ribbon.
function praiseArt(e,tone){
  const big=!!e.count,scale=clamp(overlay.width/sw,1.75,3);
  const art=document.createElement('canvas');
  art.width=Math.ceil(264*scale);art.height=Math.ceil(120*scale);
  const g=art.getContext('2d',{willReadFrequently:true});
  g.scale(scale,scale);g.translate(132,60);
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  const font='px "Arial Rounded MT Bold","Arial Black","Trebuchet MS",Arial,sans-serif';
  const size=big?41+Math.min(6,e.level):e.snack!==null?30:26;
  const ink='#52134d',accent=e.level>=5?'#ff2279':big?'#de3155':'#008d9e';
  g.font='900 '+size+font;
  const glyphs=[...e.praise].map(letter=>({letter,w:g.measureText(letter).width+.054*size}));
  const span=glyphs.reduce((n,a)=>n+a.w,0);
  const width=Math.min(big?195+Math.min(14,e.level*3):118,span);
  let cursor=-span/2;
  for(const l of glyphs){
    l.x=cursor+l.w/2;cursor+=l.w;
    const a=2*l.x/span;
    l.y=(big?-14:-9)+(big?8:4)*a*a;
    l.angle=a*.13;
  }
  g.save();g.scale(width/span,1);
  const palette=e.level===10?['#ffbb17','#ff778a','#ff99ff','#a0adff','#4adfff','#2ffff9','#84ff9f','#fff443','#ffbe28','#ff749b']:[tone];
  const faces=palette.map(col=>ramp(g,-size*.38,size*.36,
    ['#fff','#fffde6',big&&palette.length===1?'#ffef91':'#ffffff',col,col,'#fff2aa']));
  const trim=ramp(g,-size*.4,size*.5,['#fffbd0','#ffcb3f','#ff8b13','#ffdf58']);
  const layers=[[.426,4,ink],[.387,2,trim],[.31,3,ink],[.274,0,'#8e1555'],
    [.203,0,accent],[.12,1.3,ink],[.059,-.6,'#fff9d7'],[.009,0,null]];
  for(const [thickness,dy,color]of layers)for(const [i,l] of glyphs.entries()){
    g.save();g.translate(l.x,l.y+dy);g.rotate(l.angle);g.transform(1,0,-.09,1,0,0);
    g.strokeStyle=g.fillStyle=color||faces[i%faces.length];g.lineWidth=thickness*size;
    g.strokeText(l.letter,0,0);if(!color)g.fillText(l.letter,0,0);
    g.restore();
  }
  g.restore();
  const tag=e.combo>1?'COMBO ×'+e.combo:e.count>1?e.count+' LINES':'';
  const score='+'+e.gain;
  g.translate(0,big?31:18);
  g.font='900 '+(big?17:14)+font;
  const scoreWidth=Math.min(79,g.measureText(score).width+2);
  g.font='900 15'+font;
  const badge=tag?Math.min(104,g.measureText(tag).width)+13:0;
  const h=big?13:10,half=(badge+scoreWidth)/2+(big?12:8);
  const ribbon=ramp(g,-h,h,['#ffb5c6','#ff4092','#e80566','#ac004d','#e11464']);
  for(const s of [-1,1]){
    g.save();g.translate(s*half,2);g.scale(s,1);
    g.beginPath();g.moveTo(-7,-7);g.lineTo(18,-10);g.lineTo(12,0);g.lineTo(19,h);
    g.lineTo(-6,8);g.closePath();g.strokeStyle=ink;g.lineWidth=3;g.stroke();
    g.fillStyle=ribbon;g.fill();g.strokeStyle='#ffc040';g.lineWidth=1;g.stroke();g.restore();
  }
  g.beginPath();g.roundRect(-half,-h,2*half,2*h,6);
  g.strokeStyle=ink;g.lineWidth=5;g.stroke();g.strokeStyle='#ffe278';g.lineWidth=2.8;g.stroke();
  g.fillStyle=ramp(g,-h,h,['#be64ec','#8424bb','#5b1489','#7b1cb1']);g.fill();
  if(tag){
    g.save();g.translate(-half+badge/2+2,0);
    g.beginPath();g.roundRect(-badge/2,-h+1,badge,2*h-2,5);
    g.fillStyle=ribbon;g.fill();g.strokeStyle='#ffbd78';g.lineWidth=1;g.stroke();
    g.strokeStyle='#90204b';g.lineWidth=2;g.strokeText(tag,0,1,badge-8);
    g.fillStyle='#fffbe8';g.fillText(tag,0,0,badge-8);g.restore();
  }
  g.font='900 '+(big?17:14)+font;
  g.lineWidth=2.8;g.strokeStyle=ink;g.strokeText(score,badge/2,1,scoreWidth);
  g.fillStyle='#fffaa0';g.fillText(score,badge/2,0,scoreWidth);
  return {art,width};
}
function crown(level,u){
  fx.save();fx.translate(0,-50-2*sin(u*10));fx.rotate(-.1+.09*sin(9*u));
  const k=.8+.05*level;fx.scale(k,k);
  fx.beginPath();fx.moveTo(-14,8);fx.lineTo(-20,-7);fx.lineTo(-8,0);
  fx.lineTo(0,-13);fx.lineTo(8,0);fx.lineTo(20,-7);fx.lineTo(14,8);fx.closePath();
  fx.lineJoin='round';fx.strokeStyle='#6e2942';fx.lineWidth=4;fx.stroke();
  fx.fillStyle=ramp(fx,-12,8,['#fff6a1','#ffaf08','#fff16c','#ff7811']);fx.fill();fx.lineWidth=1.7;fx.strokeStyle='#fffcac';fx.stroke();
  for(const s of [-1,0,1]){
    fx.beginPath();fx.arc(20*s,s?-7:-13,2.7,0,2*pi);
    fx.fillStyle='#ffe36b';fx.fill();glint(20*s,s?-7:-13,4,'#ffbb28');
  }
  heart(0,2,4,-.04);fx.restore();
}
// Spread the light outward in a single wave. Higher streaks add rays and orbiting stars.
// Twisting streams of color follow the score particles, then dissolve into pearls.
function comet(x,y,dx,dy,col,size){
  const length=Math.hypot(dx,dy);
  if(length<1||size<.2)return;
  fx.save();fx.translate(x,y);fx.rotate(Math.atan2(dy,dx));
  const gradient=fx.createLinearGradient(-length,0,0,0);
  gradient.addColorStop(0,col+'00');gradient.addColorStop(.72,col);gradient.addColorStop(1,'#fffed9');
  fx.fillStyle=gradient;
  fx.beginPath();fx.moveTo(-length,0);fx.lineTo(0,-size);
  fx.quadraticCurveTo(size,0,0,size);fx.closePath();fx.fill();fx.restore();
}
function shower(level,u){
  const n=level?12+2*level:8;
  for(let i=0;i<n;i++){
    const v=clamp((u-.017*(i%6))*1.14,0,1);
    if(v<=0||v>=1)continue;
    const a=2*pi*i/n+.13*sin(i*13);
    const speed=(level?74+level*4:39)*(1+.32*sin(i*9.33));
    const d=(1-(1-v)**3)*speed;
    const xx=cos(a)*d,yy=sin(a)*d-.36*d+v*v*speed*1.19;
    const c=gems[(i+level)%gems.length],r=sin(pi*Math.sqrt(v))*(3+i%5+level*.22);
    if(i%2===0){
      comet(xx,yy,xx*.26,yy*.27+v*v*speed*.44,c,r*.8);
      jewel(i%4?'mint':'sweet',xx,yy,r*1.38,c,a+v*6,.66+.36*abs(cos(v*6+i)));
    }else glint(xx,yy,r*1.35,c,a+v*3);
  }
}
// Both sides of the board send stars around the reward in opposing arcs.
function starOrbit(level,u){
  if(level<2)return;
  const radius=76+level*4;
  for(let side of [-1,1]){
    const a=u*5.4-2.12+(side<0?pi:0);
    const x=radius*cos(a),y=radius*.7*sin(a);
    for(let j=0;j<3;j++){
      const c=gems[(j+(side>0?0:2))%5];
      const d=radius-4*j;
      fx.beginPath();fx.ellipse(0,0,d,d*.7,0,a-1.52,a);
      const grad=fx.createLinearGradient(d*cos(a-1.52),d*.7*sin(a-1.52),x,y);
      grad.addColorStop(0,c+'00');grad.addColorStop(.7,c+'bb');grad.addColorStop(1,'#ffffdf');
      fx.strokeStyle=grad;fx.lineWidth=4;fx.stroke();
    }
    glint(x,y,16,'#ffec6a',a);goldStar(x,y,9,a*1.4);
  }
}
function celebrationBurst(level,tone,u){
  const k=1-(1-u)**3,r=(level?77+level*5:48)*k;
  fx.save();fx.globalAlpha*=sin(pi*Math.sqrt(u));
  if(level){
    const halo=fx.createRadialGradient(0,0,0,0,0,Math.max(1,r*1.3));
    halo.addColorStop(0,'#fffcbe');halo.addColorStop(.45,tone+'c0');halo.addColorStop(.7,'#bc35ff55');halo.addColorStop(1,tone+'00');
    fx.fillStyle=halo;fx.fillRect(-r*1.3,-r*1.3,2.6*r,2.6*r);
    const rays=12+level;
    for(let i=0;i<rays;i++){
      const a=i*2*pi/rays+u*.53;
      const len=r*(i%2?1.08:1.37);
      fx.beginPath();fx.moveTo(0,0);fx.lineTo(cos(a-.052)*len,sin(a-.052)*len);
      fx.lineTo(cos(a+.052)*len,sin(a+.052)*len);fx.closePath();
      fx.fillStyle=i%2?'#fffaca96':tone+'81';fx.fill();
      if(!subtle.matches&&u<.58){
        const d=len*(1.05+u*.68),s=sin(pi*u/.58);
        const col=candy[(i+level)%5];
        comet(cos(a)*d,sin(a)*d,cos(a)*46*s,sin(a)*46*s,col,4*s);
        glint(cos(a)*d,sin(a)*d,(8+level*.32)*s,col,a+u);
      }
    }
    for(let i=0;i<1+Math.floor(level/4);i++){
      const v=clamp(u*1.55-i*.19,0,1);
      if(v===0||v===1)continue;
      fx.lineWidth=3*(1-v);fx.strokeStyle=i%2?tone:'#fff7ce';
      fx.beginPath();fx.arc(0,0,(80+level*6)*Math.sqrt(v),0,2*pi);fx.stroke();
    }
  }
  shower(level,u);starOrbit(level,u);
  const n=5+level;
  for(let i=0;i<n;i++){
    const a=i*2.4+.6*u,dist=r*(.71+(i*17%11)*.048);
    const x=cos(a)*dist,y=sin(a)*dist+17*u*u;
    const size=(3+(i%4)+level*.36)*sin(pi*Math.sqrt(u));
    if(i%6===0)goldStar(x,y,size*1.4,a+3*u);
    else if(level>=3&&i%5===0)heart(x,y,size,cos(a)*.4);
    else glint(x,y,size*1.4,i%2?'#fffcea':candy[i%5],a);
  }
  fx.restore();
}
// At the highest levels, send paired fans of sparks from the board corners.
function fireworks(level,u){
  fx.save();fx.lineCap='round';
  for(const side of [-1,1]){
    for(let wave=0;wave<(level>=9?2:1);wave++){
      const v=(u-.13-.29*wave-(side+1)*.038)/.49;
      if(v<=0||v>=1)continue;
      const n=level+2;
      const x=side*119,y=wave?-111:113;
      const path=phase=>1-(1-phase)**2;
      for(let j=0;j<n;j++){
        const a=.03+1.52*j/(n-1),d=(j%2?58:82)+3*level;
        const dx=-side*cos(a)*d,dy=(wave?1:-1)*sin(a)*d;
        const r=path(v),tail=path(Math.max(0,v-.19));
        const px=x+dx*r,py=y+dy*r+20*v*v;
        fx.strokeStyle=candy[(j+wave)%5];fx.lineWidth=(1-v)*3.4;
        fx.beginPath();fx.moveTo(x+dx*tail,y+dy*tail+9*v*v);fx.lineTo(px,py);fx.stroke();
        glint(px,py,5*sin(pi*v),'#fffad1',j+v*3);
      }
    }
  }
  fx.restore();
}
function lightRim(level,tone,u){
  fx.save();fx.translate(bx+136,by+136);
  fx.globalAlpha*=ease(u*6)*ease((1-u)*4);
  if(level>=5&&!subtle.matches)fireworks(level,u);
  const grad=fx.createLinearGradient(-128,-128,128,128);
  const cols=level>=4?['#ff528c','#ffe45c','#65ffce','#4fdcff','#c986ff','#ff9e7d']:[tone,'#fffcc7',tone];
  cols.forEach((c,i)=>grad.addColorStop(i/(cols.length-1),c));
  fx.beginPath();fx.roundRect(-130,-130,260,260,7);
  fx.strokeStyle=grad;fx.lineWidth=4+level*.42;fx.stroke();
  fx.lineWidth=1;fx.strokeStyle='#fffdd3';fx.stroke();
  const n=4+level;
  for(let i=0;i<n;i++){
    const a=((i/n+u*.53)%1)*4;
    const d=(a%1)*260-130;
    const x=[d,130,-d,-130][Math.floor(a)],y=[-130,d,130,-d][Math.floor(a)];
    if(i%3===0)jewel('mint',x,y,7+level*.32,gems[i%5],5*u+i);
    else glint(x,y,6+3*sin(8*u+i),'#ffffff',u+i);
  }
  fx.restore();
}
// Keep the landing pads flat on the board and the bonus fish visible.
function previewPads(t){
  const p=tray[selected],valid=fits(p,aim.x,aim.y);
  fx.save();fx.translate(bx+8,by+7);
  const pulse=.5+.5*sin(t*.005);
  for(const [i,[dx,dy]] of p.pts.entries()){
    const x=aim.x+dx,y=aim.y+dy;
    if(x<0||y<0||x>=N||y>=N)continue;
    fx.save();fx.translate((x+.5)*T,(y+.5)*T);
    fx.beginPath();fx.roundRect(-14.8,-14.8,29.6,29.6,4);
    fx.strokeStyle=valid?'#057858':'#923537';fx.lineWidth=2;fx.stroke();
    fx.beginPath();fx.roundRect(-14,-14,28,28,3.6);
    fx.strokeStyle=valid?'#dbffba':'#ffd0b2';fx.lineWidth=1.55;fx.stroke();
    if(valid&&key(x,y)!==fish){
      fx.fillStyle=ramp(fx,-14,14,['#dcff8f','#64fb99','#27de96','#05bc85']);fx.fill();
      fx.fillStyle='#ffffff59';fx.beginPath();fx.roundRect(-12,-12,24,4,2);fx.fill();
      fx.fillStyle='#05836473';fx.beginPath();
      fx.ellipse(0,4,5.3,3.9,0,0,pi*2);
      for(let j=-1.5;j<2;j++){
        const h=-5.5+abs(j)*2;
        fx.moveTo(j*4+1.8,h);fx.ellipse(j*4,h,1.69,2.43,j*.31,0,pi*2);
      }
      fx.fill();
    }
    if(valid&&(i===0||i===p.pts.length-1)){
      const s=i?1:-1;
      glint(13*s,13*s,3+5*(i?pulse:1-pulse),'#eaff8a',t*.001);
    }
    fx.restore();
  }
  fx.restore();
}
// Trace the outside edges of the footprint as the kitten settles into the box.
function fitGlow(e,age,tone){
  const u=clamp(age/490,0,1);
  if(u<=0||u>=1)return;
  const pts=cells(e.p);
  fx.save();fx.translate(bx+8,by+7);fx.globalAlpha=sin(pi*Math.sqrt(u));
  fx.beginPath();
  for(const [x,y]of pts)for(let j=0;j<4;j++){
    const dx=[1,0,-1,0][j],dy=[0,1,0,-1][j];
    if(pts.some(([i,k])=>i===x+dx&&k===y+dy))continue;
    const r=16+4*sin(pi*Math.sqrt(u)),a=(x+.5)*T+dx*r,b=(y+.5)*T+dy*r;
    fx.moveTo(a+dy*r,b-dx*r);fx.lineTo(a-dy*r,b+dx*r);
    glint(a+dy*(u-.5)*27,b-dx*(u-.5)*27,5,tone,u);
  }
  fx.lineCap='round';fx.strokeStyle=tone+'55';fx.lineWidth=6;fx.stroke();
  fx.lineWidth=1.45;fx.strokeStyle='#fffbc4';fx.stroke();fx.restore();
}
// A single expanding pulse around the streak number. Leave the board readable.
function comboPulse(age,tier,tone){
  const u=clamp(age/545,0,1);
  if(!u||u===1||subtle.matches)return;
  fx.save();fx.translate(compact?233:69,compact?by-37:by+151);
  const r=1-(1-u)**3;
  fx.globalAlpha=1-u*u;
  fx.beginPath();fx.ellipse(0,0,21+21*r,8+14*r,0,0,2*pi);
  fx.strokeStyle=tone;fx.lineWidth=4*(1-u);fx.stroke();
  fx.lineWidth=1;fx.strokeStyle='#fffdcf';fx.stroke();
  for(let j=0;j<8;j++){
    const a=pi*j/4+.18*u,x=cos(a)*(14+27*r),y=sin(a)*(7+17*r);
    const s=sin(pi*Math.sqrt(u));
    if(j%2)glint(x,y,8*s,tone,a);
    else goldStar(x,y,(5+tier*.28)*s,a+u);
  }
  fx.restore();
}
function paintRewards(t){
  fx.clearRect(0,0,sw,sh);
  events=events.filter(e=>e.petted?t-e.t<930:(t-e.t)*e.tempo<(e.count?1520:930));
  if(phase==='paused'||phase==='over'&&!flights.length)return;
  if(aim&&selected>=0&&!drag?.moving)previewPads(t);
  for(const e of events){
    if(t<e.t)continue;
    const age=(t-e.t)*(e.tempo??1),{p,count,level:tier}=e;
    const x=bx+8+(p.x+p.pts[0][0]+.5)*T,y=by+8+(p.y+p.pts[0][1]+.5)*T;
    if(e.petted){
      for(let i=0;i<3;i++){
        const u=clamp((age-i*104)/700,0,1);
        if(u>0&&u<1)heart(x+(i-1)*(9+12*u)+sin(u*6)*3,y-10-u*31,7*Math.pow(sin(pi*u),.54),(i-1)*.21);
      }
      continue;
    }
    const tone=sparks[tier];
    if(selected===-1)fitGlow(e,age,e.snack!==null?gems[0]:tone);
    if(count){
      if(selected<0)comboPulse(age,tier,tone);
      for(const n of e.rows)beam(n,false,age,tone,tier);
      for(const n of e.cols)beam(n,true,age,tone,tier);
      // Sweets tumble in from the rim and fall past the clear.
      const pieces=5+2*tier;
      for(let i=0;i<pieces;i++){
        const u=(age-105-(i*131%405))/850;
        if(u<=0||u>=1)continue;
        const x=bx+16+((i*97+tier*61)%241)+9*sin(i+u*6);
        const y=by-9+294*u*u;
        const r=(7+i%4+tier*.31)*Math.min(1,u*8,(1-u)*7);
        jewel(['mint','sweet','heart','crystal'][i%4],x,y,r,gems[(i+tier)%5],i+u*(i%2?5:-5),.76+.24*cos(i+u*8));
      }
      // Colored streaks and starbursts launch out of every completed cell.
      for(const vertical of [false,true])for(const line of vertical?e.cols:e.rows){
        for(let i=0;i<8;i++)for(const side of [-1,1]){
          const u=clamp((age-16-abs(i-3.5)*38)/550,0,1);
          if(u<=0||u>=1)continue;
          const d=(1-(1-u)**3)*(30+tier*4+(i*31%43)),k=(i+.5)*T;
          const dx=vertical?side*d:(i-3.5)*u*5,dy=vertical?(i-3.5)*u*5:side*d;
          const a=bx+8+(vertical?(line+.5)*T:k),b=by+7+(vertical?k:(line+.5)*T);
          fx.save();fx.globalAlpha=1-u*u;
          fx.strokeStyle=candy[(i+side+3)%5];fx.lineWidth=4.3*(1-u);fx.lineCap='round';
          fx.beginPath();fx.moveTo(a+dx*.6,b+dy*.6);fx.lineTo(a+dx,b+dy);fx.stroke();
          const c=gems[(i+side+2)%5];
          glint(a+dx,b+dy,(10+tier*.58)*sin(pi*u),c,u*3);
          jewel(i%2?'sweet':'mint',a+dx,b+dy,(7+tier*.3)*sin(pi*u),c,i+u*6);
          fx.restore();
        }
      }
    }
    // Carry the points to the score counter, with an extra golden trail for a fish.
    const fish=e.snack!==null;
    const sx=fish?bx+8+(e.snack%8+.5)*T:x,sy=fish?by+8+((e.snack>>3)+.5)*T:y;
    const tx=compact?55:69,ty=compact?by-38:by+40;
    const start=count?320:60,amount=count?6:fish?4:2;
    for(let j=0;j<amount;j++){
      const u=clamp((age-start-j*46)/530,0,1);
      if(u<=0||u>=1)continue;
      const arc=sin(pi*u),w=u*u;
      const px=sx+(tx-sx)*w+arc*((j%3-1)*16+22);
      const py=sy+(ty-sy)*w-arc*(30+4*j);
      const prev=Math.max(0,u-.13),trail=sin(pi*prev);
      const dx=(tx-sx)*(w-prev*prev)+(arc-trail)*((j%3-1)*16+22);
      const dy=(ty-sy)*(w-prev*prev)-(arc-trail)*(30+4*j);
      comet(px,py,dx,dy,gems[j%5],3.4*arc);
      if(j===0||j===3)pawPrint(px,py,7.3*Math.sqrt(arc),'#ffb20b',-.42+arc*.73);
      else glint(px,py,7.4*arc,j%2?'#ffdf4a':'#ffffea',u*4);
    }
    const pulse=clamp((age-start-465)/270,0,1);
    if(pulse>0&&pulse<1)for(let j=0;j<6;j++){
      glint(tx+29*cos(j*pi/3),ty+13*sin(j*pi/3),6*sin(pi*pulse),tone,pulse);
    }
    if(selected!==-1||events.some(q=>!q.petted&&q.t>e.t))continue;
    const u=clamp((age-(count?175:18))/(count?1300:825),0,1);
    if(u<=0||u>=1)continue;
    const {art,width}=e.artwork??=praiseArt(e,tone);
    const scale=ease(u*8.5)+.115*sin(pi*ease((u-.065)*5.2));
    const margin=width*.55+26;
    const cx=count?sw/2:clamp(x,bx+margin,bx+272-margin);
    const cy=count?clamp(sy+12,by+106,by+196):y-by<110?y+76:y-58;
    fx.save();
    fx.globalAlpha=ease((1-u)*4.6);
    if(tier>=2)lightRim(tier,tone,u);
    fx.translate(cx,cy+4-19*u);
    celebrationBurst(tier,tone,u);
    fx.rotate(-.057+.038*sin(u*6));
    const bounce=sin(6*pi*u)*Math.exp(-6*u)*.13;
    fx.scale(scale*(1-bounce),scale*(1+bounce));
    if(tier>=5)crown(tier,u);
    fx.drawImage(art,-132,-60,264,120);
    if(count&&!subtle.matches&&u>.17&&u<.55){
      // Sweep the highlight over just the letters, using the cached alpha mask.
      const q=(u-.17)/.38,x=(q-.5)*(width+72);
      fx.save();fx.beginPath();fx.moveTo(x-6,-45);fx.lineTo(x+17,-45);
      fx.lineTo(x-6,14);fx.lineTo(x-29,14);fx.clip();
      fx.globalCompositeOperation='screen';fx.globalAlpha*=.68;
      fx.drawImage(art,-132,-60,264,120);fx.restore();
      glint(x,-33,10*sin(pi*q),'#fff169',u);
    }
    const spread=width/2+(count?17:13);
    for(const side of [-1,1]){
      const py=-8+4*sin(10*u+side);
      if(tier>=2)pawPrint(side*spread,py,9,tone,side*.33);
      else goldStar(side*spread,py,count?10:7,side*(.22+.28*sin(8*u)));
      glint(side*(spread-6),py-13,6+2*cos(12*u),'#fffceb',u);
    }
    glint((width-12)*(ease((u-.18)*2.6)-.5),count?-28:-18,(count?8:5)*sin(pi*ease((u-.18)*2.6)),'#fff',u);
    fx.restore();
  }
}
let overlayDirty=false,pausedFrame=false,frameStep=0;
function render(t){
  if(!atlasReady)return;
  frameStep=clamp(t-timestamp,0,80);
  timestamp=t;
  R.background();boardScene(t);
  const stamp=[phase,score,moves,playable.join(''),best,combo,selected,drag?.moving,drag?.board,aim&&fits(tray[selected],aim.x,aim.y),note&&t-note.t<1000,!!flights.length,muted].join();
  hudChanged=stamp!==lastHud;
  if(hudChanged){ctx.clearRect(0,0,sw,sh);lastHud=stamp}
  showTray(t);hud(t);
  R.flush();
  const needsFx=events.length>0||!!aim&&!drag?.moving;
  if(hudChanged)overlay.style.opacity=drag?.moving?'.26':'1';
  if(overlayDirty||needsFx)paintRewards(t);
  overlayDirty=needsFx;
}
function resize(){
  const w=root.clientWidth,h=root.clientHeight;
  if(!w||!h)return;
  release();compact=w/h<1.03;
  sw=compact?288:556;
  sh=compact?clamp(Math.round(h/w*sw),540,598):366;
  const zoom=Math.min(w/sw,h/sh);
  const dpr=Math.min(2.5,devicePixelRatio||1,Math.sqrt(1800000/(w*h)));
  const pixelRatio=Math.min(dpr,Math.sqrt((lite?245000:850000)/(w*h)));
  backdrop=null;lastHud='';
  vw=w/zoom;vh=h/zoom;
  canvas.width=Math.round(w*pixelRatio);canvas.height=Math.round(h*pixelRatio);
  screen.width=Math.round(sw*zoom*dpr);screen.height=Math.round(sh*zoom*dpr);
  ctx.setTransform(screen.width/sw,0,0,screen.height/sh,0,0);
  overlay.width=screen.width;overlay.height=screen.height;
  fx.setTransform(overlay.width/sw,0,0,overlay.height/sh,0,0);
  stage.style.width=sw*zoom+'px';stage.style.height=sh*zoom+'px';
  bx=sw/2-136;by=compact?124+Math.round((sh-540)*.42):57;
  slots=Array.from({length:3},(_,i)=>compact?
    {x:8+i*92,y:sh-115,w:88,h:82}:{x:sw-127,y:by+i*94,w:116,h:84});
  slots.forEach(({x,y,w,h},i)=>target(String(i),'Select cat '+(i+1),x,y,w,h));
  render(gameTime());
}
function activate(id){
  pausedFrame=false;
  startSound();
  if(id==='sound'){
    muted=!muted;
    if(muted)hush();
    else {startSound();sound('pop',.35);meow(0,.075)}
  }else if(id==='play'){
    if(phase==='over')start();
    else phase=phase==='paused'?'play':'paused';
    release();hush();sound(phase==='play'?'pop':'pick',.38,phase==='play'?1.12:.88);
  }else if(phase==='play'){
    const i=Number(id);
    if(!tray[i])return;
    if(!playable[i]){invalid(i);return}
    if(selected===i)release();
    else {selected=i;aim=null;sound('pick',.32)}
    return;
  }
  save();
}
function coords(e){
  const r=screen.getBoundingClientRect();
  return {x:(e.clientX-r.left)*sw/r.width,y:(e.clientY-r.top)*sh/r.height};
}
function onBoard(x,y){return x>=bx+8&&x<bx+8+B&&y>=by+8&&y<by+8+B}
// Aim at the center of the shape, independent of fit, score or nearby gaps.
function pointerSpot(px,py,p){
  if(!onBoard(px,py))return null;
  return {x:Math.round((px-bx-8)/T-width(p)/2),y:Math.round((py-by-8)/T-height(p)/2)};
}
function moveDrag(e){
  if(!drag||drag.id!==e.pointerId)return;
  const pos=coords(e);
  if(!drag.moving&&Math.hypot(pos.x-drag.startX,pos.y-drag.startY)<dragThreshold)return;
  const now=gameTime();
  if(!drag.moving){drag.grab=now;drag.last=now;drag.sway=0}
  const dx=pos.x-(drag.x??pos.x);
  drag.sway=clamp(drag.sway*Math.exp((drag.last-now)/65)+dx*.002,-.045,.045);
  drag.last=now;drag.moving=true;drag.x=pos.x;drag.y=pos.y;
  aim=pointerSpot(pos.x,pos.y,tray[selected]);
}
function returnToTray(){
  if(drag?.moving){
    const t=gameTime(),p=tray[selected],pose=heldPose(p,drag,t);
    slots[selected].returning={...pose,p,t,x:pose.x+bx+8+T/2,y:pose.y+by+8+T/2};
  }
  release();
}
root.addEventListener('pointerdown',e=>{
  if(drag||e.button!==0)return;
  const {x,y}=coords(e),cmd=e.target.dataset.cmd;
  startSound();
  if(cmd==='play'||cmd==='sound'){e.preventDefault();activate(cmd);return}
  if(phase!=='play'){
    if(onBoard(x,y)&&y>by+145&&y<by+189&&Math.abs(x-sw/2)<73)activate('play');
    return;
  }
  const board=onBoard(x,y),i=board?selected:Number(cmd);
  if(board&&i<0){
    const col=Math.floor((x-bx-8)/T),row=Math.floor((y-by-8)/T);
    const p=pile.find(q=>cells(q).some(([u,v])=>u===col&&v===row));
    if(p&&!(hiddenUntil.get(p)>gameTime())){
      const t=gameTime();
      if(!events.some(a=>a.petted&&a.p===p&&t-a.t<350)){
        events.push({p,t,petted:true});
        meow(p.id);announce('Happy kitten!');
      }
    }
    return;
  }
  if(!tray[i])return;
  e.preventDefault();
  if(!playable[i]){invalid(i);return}
  const same=selected===i;
  selected=i;aim=board?pointerSpot(x,y,tray[i]):null;
  drag={id:e.pointerId,startX:x,startY:y,moving:false,board,same};
  root.setPointerCapture(e.pointerId);
  if(!board)sound('pick',.32,1+i*.055);
});
root.addEventListener('pointermove',e=>{
  if(drag)moveDrag(e);
  else if(selected>=0&&e.pointerType==='mouse'){
    const {x,y}=coords(e);
    aim=pointerSpot(x,y,tray[selected]);
  }
});
root.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const g=drag,i=selected,p=tray[i],pos=coords(e);
  if(!g.moving&&!g.board){
    drag=null;
    if(g.same||Math.hypot(pos.x-g.startX,pos.y-g.startY)>=dragThreshold)release();
    return;
  }
  // Never re-aim on lift. A different or invalid release returns the cat.
  const end=pointerSpot(pos.x,pos.y,p);
  if(!aim||!end||aim.x!==end.x||aim.y!==end.y){returnToTray();return}
  if(!fits(p,aim.x,aim.y)){returnToTray();invalid(i);return}
  place(i,aim.x,aim.y,g.moving?heldPose(p,g,gameTime()):null);
});
function cancel(e){if(drag?.id===e.pointerId)returnToTray()}
root.addEventListener('pointercancel',cancel);
root.addEventListener('lostpointercapture',cancel);
root.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('keydown',e=>{
  if(drag||e.ctrlKey||e.altKey||e.metaKey)return;
  const k=e.code;
  if(e.target.tagName==='BUTTON'&&['Space','Enter'].includes(k))return;
  if(!['KeyM','KeyP','Escape','Digit1','Digit2','Digit3','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','Enter'].includes(k))return;
  e.preventDefault();
  if(e.repeat&&!k.startsWith('Arrow'))return;
  if(k==='KeyM'){activate('sound');return}
  if(k==='Escape'&&selected>=0){release();return}
  if(k==='KeyP'||k==='Escape'||(phase!=='play'&&(k==='Enter'||k==='Space'))){activate('play');return}
  if(phase!=='play')return;
  if(k.startsWith('Digit')){
    const i=Number(k.slice(-1))-1;
    if(!playable[i])return;
    startSound();sound('pick',.32,1+i*.055);
    selected=i;aim=firstFit(tray[i]);return;
  }
  if(selected<0)selected=playable.findIndex(Boolean);
  const p=tray[selected];
  if(!aim){aim=firstFit(p);return}
  if(k==='Space'||k==='Enter'){startSound();place(selected,aim.x,aim.y);return}
  aim.x=clamp(aim.x+(k==='ArrowRight')-(k==='ArrowLeft'),0,N-width(p));
  aim.y=clamp(aim.y+(k==='ArrowDown')-(k==='ArrowUp'),0,N-height(p));
});
window.addEventListener('blur',release);
// Use a shared monotonic play clock so suspended tabs and pauses do not skip a jump.
let clock=performance.now(),wall=clock,frozen=false;
function gameTime(now=performance.now()){
  if(now>wall){
    if(!frozen)clock+=Math.min(now-wall,80);
    wall=now;
  }
  frozen=document.hidden||phase==='paused';
  return clock;
}
document.addEventListener('visibilitychange',()=>gameTime());
new ResizeObserver(resize).observe(root);
function frame(t){
  if(sw&&!document.hidden){
    const now=gameTime(t);
    if(!frozen||!pausedFrame)render(now);
    pausedFrame=frozen&&atlasReady;
  }
  requestAnimationFrame(frame);
}
resize();requestAnimationFrame(frame);
})();
