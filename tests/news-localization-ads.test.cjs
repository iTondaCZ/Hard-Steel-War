const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function locale(){
  const context=vm.createContext({window:{},URLSearchParams});
  for(const name of ['news-data.js','news-i18n.js'])vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),context);
  return {context,i18n:context.HSWNewsI18n,posts:context.window.HSW_NEWS_POSTS};
}
test('every published article has a complete English translation with the same stable identity',()=>{
  const {i18n,posts}=locale();
  for(const original of posts){
    const translated=i18n.localizePost(original,'en');
    assert.equal(translated.id,original.id);
    assert.equal(translated.date,original.date);
    assert.notEqual(translated.title,original.title);
    assert.notEqual(translated.summary,original.summary);
    assert.equal(translated.sections.length,original.sections.length);
    translated.sections.forEach((section,index)=>{
      assert.notEqual(section.heading,original.sections[index].heading);
      assert.notEqual(section.text,original.sections[index].text);
      assert.equal((section.items||[]).length,(original.sections[index].items||[]).length);
    });
    assert.equal(i18n.localizePost(original,'cs'),original);
  }
});
test('navigation, form labels, placeholders and accessible labels all have translations',()=>{
  const {i18n}=locale(),html=fs.readFileSync(path.join(root,'news.html'),'utf8');
  const texts=[...html.matchAll(/<([a-z0-9]+)\b[^>]*\bdata-i18n(?=[\s>])[^>]*>([^<]*)<\/\1>/g)].map(match=>match[2].trim());
  const placeholders=[...html.matchAll(/placeholder="([^"]*)"[^>]*data-i18n-placeholder/g)].map(match=>match[1]);
  const labels=[...html.matchAll(/aria-label="([^"]*)"[^>]*data-i18n-aria/g)].map(match=>match[1]);
  const missing=[...new Set([...texts,...placeholders,...labels])].filter(text=>text&&!Object.hasOwn(i18n.en,text));
  assert.deepEqual(missing,[]);
  assert.ok(texts.length>60);
});
test('explicit language links override saved settings and unsupported languages fall back to Czech',()=>{
  const {i18n}=locale();
  assert.equal(i18n.resolveLanguage('?lang=en','cs'),'en');
  assert.equal(i18n.resolveLanguage('?lang=cs','en'),'cs');
  assert.equal(i18n.resolveLanguage('','en'),'en');
  assert.equal(i18n.resolveLanguage('?lang=de',null),'cs');
  const en=i18n.translate('Komentář byl přidán.','en');
  assert.equal(en,'Your comment was posted.');
  assert.equal(i18n.translate(en,'cs'),'Komentář byl přidán.');
  assert.equal(i18n.translate('Pro návrh stačí e-mail. Hlasuješ jako {name}.','en',{name:'velitel'}),'All you need to suggest an idea is an email. Voting as velitel.');
});
