// 대전 필드의 셰이더. 칸의 높이, 수, 주인은 텍스처에서 읽으므로, 메시는 상자 하나뿐입니다.
// 지켜야 할 것은 js/stage/shaders.js의 머리말과 같습니다.
import { HEAD, ENV } from '../../stage/shaders.js';

const CELL = `
precision highp usampler2D;
uniform usampler2D uState,uNum; uniform sampler2D uGlow; uniform int uN; uniform float uTime,uRise,uFall,uNumT;
const float H=.42;
// uState: r 깃발(1 내 것, 2 상대 것, 4 봉인, 8 약해짐, 16 명소, 32 파괴됨, 64 배치 구역), g 값, b 내구도, a 높이+128 (0은 낭떠러지)
// uGlow: r 보이는 정도, g 번쩍임, b 표시, a 무너진 정도
float h21(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*43.7);}
bool inside(ivec2 c){return c.x>=0&&c.y>=0&&c.x<uN&&c.y<uN;}
float wave(vec2 c){return .5+.25*sin(c.x*.21+sin(c.y*.13)*2.)+.25*sin(c.y*.17-c.x*.07+1.7);}
/** x 높이, y 사라진 정도 */
vec2 level(ivec2 c){
  if(!inside(c))return vec2(-7.,1.);
  uvec4 s=texelFetch(uState,c,0);
  float r=h21(vec2(c));
  bool hole=s.a==0u;
  float t=clamp((uRise-wave(vec2(c))*.52-r*.16)/.32,0.,1.);
  float u=t-1.; float e=1.+2.2*u*u*u+1.2*u*u;             // 살짝 지나쳤다 제자리로
  float y=hole?0.:(float(s.a)-128.)*H*e;
  float f=hole?clamp((uFall-r*.7)/.3,0.,1.):(s.r&32u)!=0u?texelFetch(uGlow,c,0).a:0.;
  return vec2(y-f*f*7.,f);
}`;

export const FIELD_VS = `${HEAD}${CELL}
uniform mat4 uVP; uniform ivec2 uOrg; uniform int uLod,uSide;
out vec3 vW; out vec3 vN; flat out ivec2 vC; out float vGone; out float vTop;
const vec2 Q[6]=vec2[6](vec2(0,0),vec2(0,1),vec2(1,0),vec2(1,0),vec2(0,1),vec2(1,1));
void main(){
  int v=gl_VertexID, face=v/6; vec2 q=Q[v-face*6];
  ivec2 c=uOrg+ivec2(gl_InstanceID%uSide,gl_InstanceID/uSide)*uLod;
  float L=float(uLod), o=float(uN)*.5;
  vec2 a=level(c);
  vC=c; vGone=a.y; vTop=face==0?1.:0.;
  vec3 p; vN=vec3(0.,1.,0.);
  bool none=a.y>=1.||!inside(c);
  float y=a.x+texelFetch(uGlow,clamp(c,ivec2(0),ivec2(uN-1)),0).g*.10*step(.5,L)*(uLod==1?1.:0.);
  if(face==0)p=vec3(float(c.x)+q.x*L-o,y,float(c.y)+q.y*L-o);
  else{
    ivec2 d=face==1?ivec2(0,1):face==2?ivec2(1,0):face==3?ivec2(0,-1):ivec2(-1,0);
    vec2 b=level(c+d*uLod);
    float low=b.y>0.||uLod>1?-7.:b.x;
    if(low>=y)none=true;
    vec2 e=face==1?vec2(q.x,1.):face==2?vec2(1.,1.-q.x):face==3?vec2(1.-q.x,0.):vec2(0.,q.x);
    vN=vec3(float(d.x),0.,float(d.y));
    p=vec3(float(c.x)+e.x*L-o,mix(y,low,q.y),float(c.y)+e.y*L-o);
  }
  vW=p;
  gl_Position=none?vec4(2.,2.,2.,1.):uVP*vec4(p,1.);
}`;

export const FIELD_FS = `${HEAD}${CELL}${ENV}
in vec3 vW; in vec3 vN; flat in ivec2 vC; in float vGone; in float vTop; out vec4 o;
uniform sampler2D uDigit; uniform vec3 uEye; uniform vec2 uDir; uniform vec4 uCloud[14]; uniform float uShade,uSeen,uHaze; uniform vec3 uMine,uFoe;
float ink(vec2 p,uint v,out float px){
  int n=v<10u?1:v<100u?2:v<1000u?3:4;
  // 네 자리는 글자를 조금 좁혀, 칸을 거의 채울 만큼 크게 씁니다.
  float tall=n<3?.62:n==3?.56:.48, w=n==1?.40:n==2?.35:n==3?.295:.236;
  vec2 g=vec2(p.x/w+float(n)*.5,p.y/tall+.5);
  vec2 dx=dFdx(p)/vec2(w*10.,tall), dy=dFdy(p)/vec2(w*10.,tall);
  px=1./max(length(vec2(length(dFdx(p)),length(dFdy(p)))),1e-5);
  int i=int(floor(g.x));
  if(i<0||i>=n||g.y<0.||g.y>1.)return 0.;
  for(int k=n-1;k>i;k--)v/=10u;
  float d=float(v%10u);
  return textureGrad(uDigit,vec2((d+fract(g.x))*.1,g.y),dx,dy).r;
}
/** 그늘에 쓰는 높이. 지형이 솟는 동안에는 어림으로 충분합니다. */
float tall(ivec2 c){if(!inside(c))return -7.;uint a=texelFetch(uState,c,0).a;return a==0u?-7.:(float(a)-128.)*H*clamp(uRise*1.5-.4,0.,1.);}
void main(){
  float half_=float(uN)*.5;
  ivec2 c=vTop>.5?clamp(ivec2(floor(vW.xz+half_)),ivec2(0),ivec2(uN-1)):vC;
  uvec4 s=texelFetch(uState,c,0); vec4 g=texelFetch(uGlow,c,0);
  uint fl=s.r;
  float h=(s.a==0u?0.:float(s.a)-128.)*uRise;
  vec3 N=normalize(vN),V=normalize(uEye-vW);
  vec3 L=normalize(vec3(-.52,.78,.36));
  float far=length(uEye-vW);
  float r=h21(vec2(c)+3.);
  bool mine=(fl&67u)==1u,foe=(fl&67u)>1u,seal=(fl&4u)!=0u,soft=(fl&8u)!=0u,land=(fl&16u)!=0u;
  vec3 team=mine?uMine:(fl&64u)!=0u?vec3(.98,.53,.05):(fl&3u)==3u?vec3(.02,.68,.48):uFoe;
  float own=(mine||foe)?1.:0.;
  float seen=mix(1.,g.r,uSeen);
  // 바탕: 높을수록 희고 낮을수록 푸릅니다.
  vec3 base=mix(vec3(.60,.76,.955),vec3(.93,.975,1.02),clamp(.60+h*.075+(r-.5)*.07,0.,1.));
  vec3 col;
  if(vTop>.5){
    vec2 uv=fract(vW.xz+half_);
    vec2 e=min(uv,1.-uv); float ed=min(e.x,e.y); float w=max(fwidth(vW.x),fwidth(vW.z))*1.1;
    col=base*(.93+.07*smoothstep(.0,.5,ed));
    // 칸을 비스듬히 가르는 빛: 유리판의 결
    float cut=smoothstep(-.012,.012,uv.x*.9+uv.y*.42-.62-(r-.5)*.5);
    col*=mix(.972,1.018,cut);
    float px;
    vec2 p=mat2(uDir.x,uDir.y,-uDir.y,uDir.x)*(uv-.5);
    float nt=clamp((uNumT-h21(vec2(c)+9.)*.8)/.2,0.,1.);
    uint v=texelFetch(uNum,c,0).r;
    if(nt<1.)v=uint(h21(vec2(c)+floor(uTime*18.))*9998.)+1u;
    float k=ink(p,v,px)*step(.001,nt);
    float near=smoothstep(8.,14.,px);
    float fine=smoothstep(4.,9.,px);
    if(own>0.){
      col=mix(col,team*(.55+.45*col),.44*mix(.6,1.,seen));
      // 영역의 가장자리만 밝은 띠로 두릅니다.
      uint m=fl&67u; float b=1.;
      #define SAME(D) (inside(c+D)&&(texelFetch(uState,c+D,0).r&67u)==m)
      if(!SAME(ivec2(-1,0)))b=min(b,uv.x); if(!SAME(ivec2(1,0)))b=min(b,1.-uv.x); if(!SAME(ivec2(0,-1)))b=min(b,uv.y); if(!SAME(ivec2(0,1)))b=min(b,1.-uv.y);
      float line=1.-smoothstep(.075,.075+w*1.5,b);
      float halo=(1.-smoothstep(0.,.5,b))*.35;
      col=mix(col,mix(team*1.15,vec3(1.),.22),line*.92*mix(.55,1.,seen))+team*halo*.35*seen;
      float hurt=1.-float(s.b)/255.;
      if(hurt>.01&&b>-1.){float z=abs(fract((uv.x+uv.y)*3.2+r)-.5)*2.;col=mix(col,vec3(.16,.26,.52),smoothstep(.72,.78,z)*min(.75,hurt*1.1)*fine);}
    }
    col=mix(col,vec3(1.03,1.05,1.07),(1.-smoothstep(.014,.014+w*1.4,ed))*.55*fine);
    vec3 dark=mix(vec3(.24,.40,.68),vec3(.07,.20,.46),clamp((float(s.g)-16.)/32.,0.,1.));
    if(own>0.)dark=mix(dark,team*.45,.6);
    if(land&&nt>=1.){
      vec3 iri=.5+.5*cos(6.283*(vec3(.0,.16,.33)+uv.x*.5+uv.y*.35+dot(V,vec3(.6,.2,.5))*.9+uTime*.05));
      col=mix(col,iri*vec3(.75,.95,1.15)+.28,.42*mix(.45,1.,seen));
      float corner=step(.5,step(ed,.10)*(1.-step(.30,min(abs(uv.x-.5)<.5?min(uv.x,1.-uv.x):1.,1.))*step(.30,min(uv.y,1.-uv.y))));
      col=mix(col,vec3(1.15),(1.-smoothstep(.05,.05+w,ed))*.8);
      dark=vec3(.10,.10,.44);
    }
    col=mix(col,dark,k*near*(.80+.20*seen));
    col+=vec3(.35,.75,1.1)*k*(1.-nt)*1.4*near;
    col+=vec3(.25,.55,.85)*(nt>0.&&nt<1.?1.-nt:0.)*.45;
    if(soft){float q=length(fract(uv*4.)-.5);col=mix(col,vec3(.05,.72,.68),(1.-smoothstep(.16,.20,q))*.55*fine);}
    if(seal){float q=min(abs(uv.x-uv.y),abs(uv.x+uv.y-1.));col=mix(col,vec3(1.2),(1.-smoothstep(.03,.03+w,q))*.8+.28+.12*sin(uTime*2.+float(c.x+c.y)));}
    // 표시: 갈 수 있는 칸, 길, 노리는 칸
    int mk=int(g.b*255.+.5);
    if(mk>0){
      float beat=.5+.5*sin(uTime*3.2-length(vW.xz-uEye.xz)*.25);
      vec3 mc=mk==1?vec3(.10,.70,1.):mk==2?vec3(1.):mk==3?vec3(.05,.45,1.):mk==4?vec3(1.,.22,.52):mk==5?vec3(.50,.28,1.):mk==6?vec3(.15,.62,1.):mk==7?vec3(.45,.75,1.):mk==8?vec3(.10,.80,.74):vec3(1.);
      float fill=mk==1?.30:mk==2?.16:mk==3?.55:mk==4?.45:mk==5?.38:mk==6?.34:mk==7?.12:mk==8?.45:.3;
      float ln=1.-smoothstep(.055,.055+w,abs(ed-.07));
      col=mix(col,mc,fill*(.8+.2*beat)*(1.-k*.7*near));
      col=mix(col,mix(mc,vec3(1.),.35)*1.12,ln*(mk==7?.35:.85)*fine);
    }
    col+=(own>0.?mix(team,vec3(1.),.5):vec3(.6,.85,1.))*g.g*1.15;
    // 높은 이웃 곁의 그늘과, 해를 가린 언덕의 그림자
    if(uShade>.5){
      float ao=0.;
      vec2 nb=vec2(uv.x<.5?-1.:1.,uv.y<.5?-1.:1.);
      float hx=tall(c+ivec2(int(nb.x),0))-vW.y,hz=tall(c+ivec2(0,int(nb.y)))-vW.y;
      ao=clamp(hx*.8,0.,1.)*(1.-smoothstep(0.,.42,e.x))+clamp(hz*.8,0.,1.)*(1.-smoothstep(0.,.42,e.y));
      col*=1.-min(ao,1.)*.26;
      float sh=0.;
      for(int i=1;i<5;i++){float t=float(i)*.62-.2;vec3 q=vW+L*t*1.5;ivec2 cc=ivec2(floor(q.xz+half_));sh=max(sh,smoothstep(.0,.16,tall(cc)-q.y));}
      col*=mix(vec3(1.),vec3(.66,.77,.94),sh*.72);
    }
    float F=.03+.5*fres(max(dot(N,V),0.),5.);
    vec3 R=reflect(-V,normalize(N+vec3(r-.5,0.,h21(vec2(c)+5.)-.5)*.10));
    col=mix(col,env(R),F*.5*seen);
    col+=vec3(1.,1.04,1.08)*pow(max(dot(R,L),0.),60.)*.28*seen;
  }else{
    float lit=.5+.5*dot(N,L);
    col=mix(vec3(.40,.57,.86),vec3(.80,.90,1.),lit*.9+.08*r);
    if(own>0.)col=mix(col,team*.8,.34);
    float top=(float(s.a)-128.)*H-vW.y;
    float seam=fract(top/H+.001); float fw=fwidth(vW.y)/H;
    col=mix(col,vec3(1.),(1.-smoothstep(.03,.03+fw,min(seam,1.-seam)))*.42*(1.-smoothstep(.15,.5,fw))*(1.-smoothstep(1.5,4.,top)));
    col=mix(col,vec3(1.1),(1.-smoothstep(0.,.045,top))*.55);
  }
  // 날씨
  for(int i=0;i<14;i++){vec4 k=uCloud[i];if(k.w==0.)continue;float d=length(vW.xz-k.xy)/k.z;float a=uRise*uRise*(1.-smoothstep(.72,1.05,d+.08*sin(atan(vW.z-k.y,vW.x-k.x+1e-4)*5.+uTime*.3)));
    if(k.w<1.5)col=mix(col,vec3(.90,.95,1.),a*.55);
    else{col=mix(col,col*vec3(.78,.86,.97),a*.8);vec2 q=fract(vW.xz*2.1+vec2(h21(floor(vW.xz*2.1)),0.))-.5;float t=fract(uTime*1.1+h21(floor(vW.xz*2.1)+7.));col+=a*vTop*(1.-smoothstep(.0,.035,abs(length(q)-t*.45)))*(1.-t)*.35;}}
  // 안 보이는 곳은 마지막으로 본 모습만 흐리게 남습니다.
  float gray=dot(col,vec3(.3,.5,.2));
  vec3 veil=mix(vec3(.50,.63,.84),vec3(.76,.86,.98),clamp(gray*1.15-.18,0.,1.));
  col=mix(veil,col,mix(.10,1.,seen));
  // 아래로 내려갈수록 빛 안개에 잠깁니다.
  float deep=smoothstep(-.9,-5.2,vW.y)*step(vW.y,-.9);
  deep=clamp((-vW.y-1.1)/3.9,0.,1.);
  vec3 mist=mix(vec3(.62,.80,.985),vec3(.80,.91,1.),.5);
  col=mix(col,mist,max(deep*deep*(3.-2.*deep),vGone*.7));
  float fog=1.-exp(-max(far-uHaze,0.)/(uHaze*1.5));
  col=mix(col,vec3(.80,.905,1.),fog*.9);
  o=vec4(col,1.);
}`;

export const UNIT_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aBar; layout(location=3) in float aRnd;
uniform mat4 uVP,uM; uniform float uCrack; out vec3 vW,vN,vB; out float vR;
void main(){vec4 w=uM*vec4(aPos+aNor*uCrack*(.3+aRnd*2.),1.);vW=w.xyz;vN=normalize(mat3(uM)*aNor);vB=aBar;vR=aRnd;gl_Position=uVP*w;}`;
export const UNIT_FS = `${HEAD}${ENV}
in vec3 vW,vN,vB; in float vR; out vec4 o; uniform vec3 uEye,uTeam; uniform float uTime,uHot,uIri,uAlpha,uPick,uEdge,uStar;
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vW); if(dot(N,V)<0.)N=-N;
  float ndv=clamp(dot(N,V),0.,1.),F=.06+.94*fres(ndv,3.5);
  vec3 b=vB/max(fwidth(vB),vec3(1e-5)); float size=1./max(length(fwidth(vW)),1e-5);
  float edge=(1.-smoothstep(.3,1.3,min(b.x,min(b.y,b.z))))*smoothstep(40.,190.,size);
  vec3 R=reflect(-V,N);
  vec3 iri=.5+.5*cos(6.283*(vec3(.0,.16,.33)+ndv*1.1+vR*.4+uTime*.05));
  vec3 t=mix(uTint,iri*vec3(.75,.9,1.15)+.1,uIri*.7);
  float face=.5+.5*sin(vR*37.+uTime*.3);
  vec3 inner=mix(t*.42,t*1.05+.10,face*.6+ndv*.45);
  inner+=uTeam*.22*(1.-ndv);
  vec3 col=mix(inner,min(env(R),vec3(1.4)),.10+F*.48);
  col+=vec3(1.4,1.5,1.6)*pow(max(dot(R,normalize(vec3(-.52,.78,.36))),0.),70.);
  col=mix(col,vec3(1.05,1.08,1.12),edge*.7);
  // 강화: 모서리의 빛과 속의 별빛
  col+=edge*uEdge*mix(uTint,vec3(1.),.35)*.42;
  float core=pow(ndv,9.)*(.85+.15*sin(uTime*2.2));
  col=mix(col,mix(uTint*1.25,vec3(1.25),core),min(uStar*core,.85));
  col+=mix(uTeam,vec3(1.),.5)*(uHot*1.3+uPick*(.16+.10*sin(uTime*5.)));
  o=vec4(col,uAlpha);
}`;

// 바닥에 눕는 판: 유닛 밑의 고리, 퍼지는 충격, 그림자
export const DISC_VS = `${HEAD}
uniform mat4 uVP; uniform vec4 uAt; out vec2 vP; // x y z 반지름
void main(){vec2 p=vec2(float(gl_VertexID&1)*2.-1.,float(gl_VertexID>>1)*2.-1.);vP=p;gl_Position=uVP*vec4(uAt.x+p.x*uAt.w,uAt.y,uAt.z+p.y*uAt.w,1.);}`;
export const DISC_FS = `${HEAD}
in vec2 vP; out vec4 o; uniform vec4 uCol; uniform float uKind,uSides,uTime,uFill,uSpin;
float gon(vec2 p,float n,float a){float t=atan(p.y,p.x+(abs(p.x)<1e-5?1e-5:0.))+a;float k=6.28318/n;return cos(floor(.5+t/k)*k-t)*length(p);}
void main(){
  float n=max(uSides,3.);
  if(uKind<.5){float d=gon(vP,n,uSpin);float w=fwidth(d);float ring=smoothstep(.70-w,.70,d)*(1.-smoothstep(.80,.80+w,d));float a=atan(vP.y,vP.x+1e-5)/6.28318+.5;float on=step(a,uFill);float inner=(1.-smoothstep(.3,.72,d))*.22;
    o=vec4(mix(uCol.rgb,vec3(1.),.25*on),uCol.a*(ring*(.28+.72*on)+inner));}
  else if(uKind<1.5){float d=gon(vP,n,uSpin);float r=mix(.15,.92,uFill);float w=.16*(1.-uFill)+.02;o=vec4(uCol.rgb*1.5,uCol.a*(1.-uFill)*(1.-smoothstep(0.,w,abs(d-r))));}
  // 강화의 고리: 세 토막으로 끊긴 원과, 그 위를 달리는 빛. uSides는 빛의 수
  else if(uKind>2.5&&uKind<3.5){float r=length(vP),w=fwidth(r),a=atan(vP.y,vP.x+1e-5)/6.28318+.5;
    float cut=fract(a*3.-uSpin*.4775);float ln=(1.-smoothstep(.016,.016+w,abs(r-.9)))*smoothstep(.0,.03,cut)*(1.-smoothstep(.86,.9,cut));
    float q=uSides>.5?fract(a*uSides-uSpin*.3183):0.;float run=uSides>.5?pow(q,7.)*(1.-smoothstep(.03,.05+w,abs(r-.9))):0.;
    o=vec4(mix(uCol.rgb,vec3(1.3),run),uCol.a*max(ln*.85,run));}
  // 겹침: 바닥에 한 겹씩 더해지는 같은 모양의 선. uFill은 겹의 수
  else if(uKind>3.5&&uKind<4.5){float d=gon(vP,n,uSpin),w=fwidth(d),k=0.;for(int i=0;i<5;i++){if(float(i)>=uFill)break;k=max(k,1.-smoothstep(.016,.016+w,abs(d-(.60-.11*float(i)))));}o=vec4(mix(uCol.rgb,vec3(1.),.45),uCol.a*k);}
  // 강화의 빛줄기
  else if(uKind>4.5){float r=length(vP),a=atan(vP.y,vP.x+1e-5)/6.28318+uSpin*.02;float f=fract(a*14.),far=mix(.82,1.,step(.5,fract(a*7.)));float ray=smoothstep(.32,.5,f)*(1.-smoothstep(.5,.68,f));o=vec4(mix(uCol.rgb,vec3(1.2),.5),uCol.a*ray*smoothstep(.34,.5,r)*(1.-smoothstep(.6*far,far,r)));}
  else{float d=length(vP);o=vec4(.10,.22,.50,uCol.a*(1.-smoothstep(.1,1.,d)));}
}`;

// 공격과 길을 잇는 빛줄기
export const BEAM_VS = `${HEAD}
uniform mat4 uVP; uniform vec3 uA,uB,uEye; uniform float uW,uArc; out vec2 vS;
void main(){float t=float(gl_VertexID>>1)/24.,s=float(gl_VertexID&1)*2.-1.;
  vec3 p=mix(uA,uB,t)+vec3(0.,uArc*4.*t*(1.-t),0.);vec3 d=normalize(uB-uA+vec3(1e-4,uArc*4.*(1.-2.*t),0.));
  vec3 k=normalize(cross(d,uEye-p)+vec3(0.,1e-5,0.));vS=vec2(t,s);gl_Position=uVP*vec4(p+k*s*uW,1.);}`;
export const BEAM_FS = `${HEAD}
in vec2 vS; out vec4 o; uniform vec4 uCol; uniform float uT,uTime,uDash;
void main(){float a=1.-smoothstep(.0,1.,abs(vS.y));
  if(uDash>.5){float q=fract(vS.x*uDash-uTime*1.6);o=vec4(mix(uCol.rgb,vec3(1.),.4),uCol.a*step(.25,q)*(1.-smoothstep(.55,.95,abs(vS.y))));return;}
  float head=smoothstep(uT-.55,uT,vS.x)*step(vS.x,uT);float core=pow(a,3.);
  o=vec4(mix(uCol.rgb*1.5,vec3(2.),core),uCol.a*head*(a*.5+core));}`;

// 늘 화면을 보는 이름표: 수와 체력
export const TAG_VS = `${HEAD}
uniform mat4 uVP; uniform vec3 uAt; uniform vec2 uSize,uPxl; uniform vec4 uUv; out vec2 vP,vU;
void main(){vec2 p=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));vP=p;vU=uUv.xy+vec2(p.x,1.-p.y)*uUv.zw;vec4 c=uVP*vec4(uAt,1.);c.xy+=(p-vec2(.5,0.))*uSize*uPxl*2.*c.w;gl_Position=c;}`;
export const TAG_FS = `${HEAD}
in vec2 vP,vU; out vec4 o; uniform sampler2D uTags; uniform vec3 uTeam; uniform float uHp,uAlpha,uPick,uGuard,uUnder; uniform vec2 uSize;
void main(){
  vec2 p=vec2(vP.x,1.-vP.y)*uSize;            // 위에서부터의 픽셀
  float cut=min(min(p.x+p.y-5.,uSize.x-p.x+p.y+100.),min(uSize.x-p.x+uSize.y-p.y-5.,1e3));
  if(cut<0.)discard;
  float deep_=max(7.,uSize.y*.26),bar=step(uSize.y-deep_,p.y);
  vec3 bg=mix(vec3(.97,.99,1.),uTeam*.92,uPick);
  float t=texture(uTags,vU).r*(1.-bar);
  vec3 col=mix(bg,mix(uTeam*.55,vec3(1.),uPick),t);
  // 막대의 왼쪽 반은 체력, 오른쪽 반은 영역이 만드는 보호막. 겹이 더 있으면 아래 겹이 짙게 비칩니다.
  float q=vP.x*2.;
  vec3 none=vec3(.70,.78,.89),shell=vec3(.20,.90,.93),deep=vec3(.07,.50,.72);
  vec3 b=q<1.?(q<uHp?mix(uTeam,vec3(1.),.6*uPick):none):(q-1.<uGuard?shell:uUnder>.5?deep:none);
  if(abs(q-1.)*uSize.x<3.)b=vec3(1.);
  col=mix(col,b,bar);
  if(bar>.5&&p.y<uSize.y-deep_+1.)col=vec3(1.);
  o=vec4(col,uAlpha*mix(.90,1.,t+bar));
}`;

// 떨어지는 조각과 빛 알갱이
export const DUST_VS = `${HEAD}
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; uniform mat4 uVP; uniform float uTime; out vec4 vC; out float vF;
const vec2 T[3]=vec2[3](vec2(-.6,-.5),vec2(.9,-.2),vec2(-.1,.75));
void main(){float t=clamp((uTime-iA.w)/iB.w,0.,1.);vec3 p=iA.xyz+iB.xyz*(1.-exp(-t*3.))*.9+vec3(0.,-2.4*t*t*iC.w,0.);
  float a=t*9.+iA.w*7.;vec2 q=T[gl_VertexID];q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;float s=.16*(1.-t)*step(.0001,t);
  vec3 r=vec3(q.x*s,q.y*s*.9,q.y*s*.6);vC=vec4(iC.rgb,1.-t);vF=.7+.5*sin(a*2.);gl_Position=t>=1.||t<=0.?vec4(2.,2.,2.,1.):uVP*vec4(p+r,1.);}`;
export const DUST_FS = `${HEAD}
in vec4 vC; in float vF; out vec4 o; void main(){o=vec4(vC.rgb*(.8+vF*.6),vC.a);}`;
