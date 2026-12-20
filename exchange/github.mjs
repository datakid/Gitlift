export default {
  async fetch(request,env){
    const headers={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
    const fail=()=>new Response('{}',{status:400,headers});
    try {
      const callback=new URL(env.REDIRECT_URI);
      const url=new URL(request.url);
      if(url.origin!==callback.origin||url.pathname!=='/oauth/github'||url.search||request.method!=='POST'||request.headers.get('Origin')!==callback.origin||!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))return fail();
      const input=new URLSearchParams(await request.text());
      const code=input.get('code'),verifier=input.get('code_verifier');
      if(!code||code.length>512||!verifier||!/^[A-Za-z0-9_-]{43}$/.test(verifier)||input.get('redirect_uri')!==callback.href||input.get('client_id')!==env.CLIENT_ID)return fail();
      const result=await fetch('https://github.com/login/oauth/access_token',{
        method:'POST',headers:{Accept:'application/json'},redirect:'error',
        body:new URLSearchParams({client_id:env.CLIENT_ID,client_secret:env.CLIENT_SECRET,code,code_verifier:verifier,redirect_uri:callback.href})
      });
      if(!result.ok)return fail();
      const {access_token}=await result.json();
      if(typeof access_token!=='string'||!access_token)return fail();
      return new Response(JSON.stringify({access_token}),{headers});
    }catch{return fail();}
  }
};
