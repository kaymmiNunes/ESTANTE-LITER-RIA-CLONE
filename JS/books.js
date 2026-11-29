/* Estante Literária — catálogo ampliado, perfil e metadados reais. */
(function (global) {
  'use strict';
  const GENRES = {
    fantasia: ['Fantasia', 'fantasy'], ficcao: ['Ficção', 'fiction'],
    misterio: ['Mistério', 'mystery'], desenvolvimento: ['Desenvolvimento pessoal', 'self-help'],
    romance: ['Romance', 'romance'], historia: ['História e biografias', 'biography']
  };
  const LOCAL = global.EstanteCatalog || [];
  const cfg = global.AppConfig || {};
  const memo = new Map();
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const workKey = s => /^(?:\/works\/)?OL\d+W$/.test(s || '') ? '/works/' + s.split('/').pop() : null;
  const cover = id => Number.isInteger(id) && id > 0 ? `https://covers.openlibrary.org/b/id/${id}-M.jpg?default=false` : null;
  const isbnCover = isbn => isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : null;
  const searchLink = b => 'https://openlibrary.org/search?q=' + encodeURIComponent((b.original || b.title) + ' ' + b.authors);
  const fields = 'key,title,author_name,cover_i,ratings_average,ratings_count,subject,language,first_sentence,isbn';
  function validRating(x) { return typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 5; }
  function profileOf(answers) {
    const counts = Object.fromEntries(Object.keys(GENRES).map(k => [k, 0]));
    const attributes = { ritmo: {}, complexidade: {}, tema: {}, epoca: {} };
    for (const answer of Object.values(answers || {})) {
      const a = typeof answer === 'string' ? {genero:answer} : answer;
      if (!a) continue;
      if (Object.hasOwn(counts,a.genero)) counts[a.genero]++;
      for (const k of Object.keys(attributes)) if (a[k]) attributes[k][a[k]] = (attributes[k][a[k]] || 0) + 1;
    }
    const sorted = Object.keys(counts).sort((a,b)=>counts[b]-counts[a]);
    const primaryGenre = counts[sorted[0]] ? sorted[0] : 'ficcao';
    const secondaryGenre = sorted[1] && counts[sorted[1]] ? sorted[1] : null;
    const dominant = (k,d)=>Object.entries(attributes[k]).sort((a,b)=>b[1]-a[1])[0]?.[0] || d;
    return { primaryGenre, secondaryGenre, primaryLabel:GENRES[primaryGenre][0], secondaryLabel:secondaryGenre?GENRES[secondaryGenre][0]:null,
      ritmo:dominant('ritmo','variado'), complexidade:dominant('complexidade','variada'), tema:dominant('tema','geral'), epoca:dominant('epoca','variada'), genreTallies:counts };
  }
  async function get(url, timeout=5500) {
    if (cfg.fetchJson) return cfg.fetchJson(url,timeout);
    const c=new AbortController(), t=setTimeout(()=>c.abort(),timeout);
    try { const r=await fetch(url,{signal:c.signal}); if(!r.ok)throw Error('HTTP '+r.status);return await r.json(); } finally { clearTimeout(t); }
  }
  function search(params) {
    return get('https://openlibrary.org/search.json?'+new URLSearchParams({...params,fields,limit:params.limit||20}));
  }
  function fromDoc(d,genre) {
    const key=workKey(d.key);
    if(!key||!d.title||!Array.isArray(d.author_name)||!d.author_name.length)return null;
    const isbn=(d.isbn||[]).find(v=>/^\d{13}$/.test(v))||null;
    return {id:key,workKey:key,title:d.title,authors:d.author_name.join(', '),authorsList:d.author_name,genre,
      categoryLabel:GENRES[genre][0],categories:Array.isArray(d.subject)?d.subject.slice(0,30):[],description:null,
      coverUrl:cover(d.cover_i)||isbnCover(isbn),averageRating:validRating(d.ratings_average)?d.ratings_average:null,
      ratingsCount:typeof d.ratings_count==='number'?d.ratings_count:null,ratingSource:'Open Library',
      isbn13:isbn,source:'Open Library',infoLink:'https://openlibrary.org'+key};
  }
  function fromLocal(b) {
    const cached=b.cached||{};
    return {...b,...cached, title:b.title,authors:b.authors,authorsList:[b.authors],genre:b.genre,
      categoryLabel:GENRES[b.genre][0],categories:[GENRES[b.genre][0],...(b.tags||[])],description:b.description,
      coverUrl:cached.coverUrl||isbnCover(b.isbn),averageRating:validRating(cached.averageRating)?cached.averageRating:null,
      ratingsCount:cached.ratingsCount??null,ratingSource:'Open Library',isbn13:b.isbn?.length===13?b.isbn:null,
      isbn10:b.isbn?.length===10?b.isbn:null,source:'Catálogo curado',infoLink:cached.infoLink||searchLink(b)};
  }
  function keyOf(b){return norm(b.original||b.title)+'|'+norm(b.authors.split(',')[0]);}
  function rank(b,p) {
    const hay=norm([b.title,b.original,b.description,...(b.categories||[])].join(' '));
    let score=b.genre===p.primaryGenre?50:b.genre===p.secondaryGenre?28:0;
    for(const term of norm(p.tema+' '+p.ritmo+' '+p.complexidade).split(' ').filter(w=>w.length>=4)) if(hay.includes(term)) score+=5;
    if(b.coverUrl)score+=4;if(b.description)score+=4;if(validRating(b.averageRating))score+=2;
    return score;
  }
  async function recommendBook(answers) {
    const profile=profileOf(answers), g=profile.primaryGenre, secondary=profile.secondaryGenre;
    let local=LOCAL.filter(b=>b.genre===g||b.genre===secondary).map(fromLocal);
    // Sorteio entre títulos de pontuação equivalente; mantém variedade a cada execução.
    local=local.map(b=>({...b,compatibilityScore:rank(b,profile)+Math.random()*4})).sort((a,b)=>b.compatibilityScore-a.compatibilityScore);
    let online=[];
    try {
      const data=await search({q:`subject:"${GENRES[g][1]}" language:por`,limit:30});
      online=(data.docs||[]).map(d=>fromDoc(d,g)).filter(b=>b&&b.coverUrl);
    } catch (_) { /* catálogo local permanece disponível */ }
    const seen=new Set(), books=[];
    // Quatro escolhas curadas + até quatro resultados em português do acervo externo.
    for(const b of [...local.slice(0,4),...online.sort((a,b)=>rank(b,profile)-rank(a,profile)),...local]) {
      const k=keyOf(b);if(seen.has(k))continue;seen.add(k);books.push(b);if(books.length===8)break;
    }
    return {profile,books,book:books[0]||null};
  }
  function sameWork(doc,b) {
    const title=norm(doc.title), author=norm(b.authors), names=(doc.author_name||[]).map(norm);
    return [b.title,b.original].filter(Boolean).some(t=>norm(t)===title)&&names.some(n=>n===author);
  }
  async function enrichBook(book) {
    const key=book.workKey||keyOf(book);
    if(memo.has(key))return memo.get(key);
    const promise=(async()=>{
      let b={...book};
      try {
        let k=workKey(b.workKey);
        if(!k) {
          const data=await search({title:b.original||b.title,author:b.authors,limit:8});
          const doc=(data.docs||[]).find(d=>sameWork(d,b));
          if(doc){const ol=fromDoc(doc,b.genre);if(ol){k=ol.workKey;b={...b,workKey:k,coverUrl:ol.coverUrl||b.coverUrl,averageRating:ol.averageRating??b.averageRating,ratingsCount:ol.ratingsCount??b.ratingsCount,infoLink:ol.infoLink};}}
        }
        if(k && (!b.description || !validRating(b.averageRating))) {
          // Busca somente os campos que faltam. Dados ausentes permanecem ausentes.
          if(!b.description) try {const work=await get('https://openlibrary.org'+k+'.json',4000);const d=typeof work.description==='string'?work.description:work.description?.value;if(d)b.description=d;}catch(_){}
          if(!validRating(b.averageRating)) try {const r=await get('https://openlibrary.org'+k+'/ratings.json',3500);if(validRating(r.summary?.average)){b.averageRating=r.summary.average;b.ratingsCount=r.summary.count??null;b.ratingSource='Open Library';}}catch(_){}
        }
      } catch (_) { /* usa sinopse local e metadados cacheados quando existirem */ }
      // Google Books apenas quando o responsável configurar uma chave restrita.
      const apiKey=cfg.googleBooks?.apiKey;
      if(apiKey && (!b.coverUrl || !b.description || !validRating(b.averageRating))) try {
        const data=await get('https://www.googleapis.com/books/v1/volumes?'+new URLSearchParams({q:`intitle:${b.original||b.title} inauthor:${b.authors}`,maxResults:10,key:apiKey}),4000);
        const item=(data.items||[]).find(x=>sameWork({title:x.volumeInfo?.title,author_name:x.volumeInfo?.authors},b));const v=item?.volumeInfo;
        if(v){b.coverUrl=b.coverUrl||v.imageLinks?.thumbnail?.replace(/^http:/,'https:');b.description=b.description||v.description;
          if(!validRating(b.averageRating)&&validRating(v.averageRating)){b.averageRating=v.averageRating;b.ratingsCount=v.ratingsCount??null;b.ratingSource='Google Books';}}
      }catch(_){}
      return b;
    })();
    memo.set(key,promise);return promise;
  }
  global.BooksEngine={buildUserProfile:profileOf,recommendBook,enrichBook};
})(window);
