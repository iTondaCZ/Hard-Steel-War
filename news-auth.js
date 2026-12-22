(() => {
 const api=globalThis.HSWNews,t=source=>api.translate(source),$=s=>document.querySelector(s);
 let storage;try{storage=localStorage;}catch{}
 const client=new api.CommunityClient(storage);
 let afterLogin=null;
 function render(){
  const session=client.session(),name=session?.meta?.username||t('Hráč');
  $('#news-account-button').textContent=session?name:t('Přihlásit se');
  $('#news-login-form').hidden=!!session;$('#news-login-profile').hidden=!session;
  $('#news-login-name').textContent=session?t('Přihlášen jako')+' '+name:'';
 }
 function changed(){render();window.dispatchEvent(new Event('news-auth-change'));}
 function open(reason='',then=null){
  render();afterLogin=then;$('#news-login-status').textContent='';
  $('#news-login-reason').textContent=t(reason);$('#news-login-reason').hidden=!reason;$('#news-login-dialog').showModal();
 }
 api.requireLogin=then=>open('Pro hlasování se přihlas.',then);
 $('#news-account-button').addEventListener('click',()=>open());
 $('#news-login-dialog').addEventListener('close',()=>{afterLogin=null;});
 $('#news-login-close').addEventListener('click',()=>$('#news-login-dialog').close());
 $('#news-login-form').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('#news-login-submit');if(button.disabled)return;
  const form=e.currentTarget;button.disabled=true;$('#news-login-status').textContent=t('Přihlašuji…');
  try{await client.login(form.elements.email.value,form.elements.password.value);const then=afterLogin;changed();$('#news-login-dialog').close();then?.();}
  catch(error){$('#news-login-status').textContent=t(error.message);}
  finally{form.elements.password.value='';button.disabled=false;}
 });
 $('#news-signout').addEventListener('click',async()=>{const pending=client.logout();changed();$('#news-login-dialog').close();await pending;});
 addEventListener('news-language-change',render);addEventListener('storage',e=>{if(e.key===api.SESSION_KEY||e.key===null)render();});render();
})();
