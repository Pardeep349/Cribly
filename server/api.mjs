import { createHash,timingSafeEqual,randomBytes } from 'node:crypto';
import { getPool,withTransaction } from './_lib/db.mjs';
import { json,readBody,method,routePath,sessionCookie,clearSessionCookie,cookieValue,requireUser,assertSameOrigin,handleError } from './_lib/http.mjs';
import { hashPassword,verifyPassword,createSessionToken,enforceRateLimit,clientIp } from './_lib/security.mjs';

const SESSION_DAYS=7;
const configuredInitialCash = Number(process.env.INITIAL_VIRTUAL_CASH ?? 10000);
const INITIAL_CASH = Number.isFinite(configuredInitialCash) && configuredInitialCash >= 0
  ? configuredInitialCash : 10000;
const STOCK_SYMBOLS=['AAPL','MSFT','GOOGL','AMZN','NVDA','TSLA','META','NFLX','AMD','INTC','ORCL','IBM','JPM','BAC','V','WMT','KO','DIS','UBER','COST'];

function safeEqualSecret(candidate, configured){
  if(typeof candidate!=='string'||typeof configured!=='string') return false;
  const a=Buffer.from(candidate,'utf8'), b=Buffer.from(configured,'utf8');
  return a.length===b.length && timingSafeEqual(a,b);
}
function validUsername(value){return typeof value==='string' && value.length>=3 && value.length<=40 && /^[a-zA-Z0-9_.@-]+$/.test(value);}
function validPassword(value){return typeof value==='string' && value.length>=8 && value.length<=128;}
function publicUser(row){return {user_id:Number(row.user_id),full_name:row.full_name,username:row.username,email:row.email??null,user_role:row.user_role};}
async function createSession(connection,userId){
  const {token,hash}=createSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await connection.execute('INSERT INTO auth_sessions(session_hash,user_id,expires_at) VALUES(?,?,?)',[hash,userId,expiresAt]);
  return token;
}
async function register(event){
  const body=readBody(event);
  const fullName=String(body.full_name||'').trim();
  const username=String(body.username||'').trim().toLowerCase();
  const password=body.password;
  if(fullName.length<2||fullName.length>80){const e=new Error('Enter a name between 2 and 80 characters.');e.statusCode=400;throw e;}
  if(!validUsername(username)){const e=new Error('Username must be 3–40 characters and use only letters, numbers, dots, underscores, @ or hyphens.');e.statusCode=400;throw e;}
  if(username==='admin@cribly'){const e=new Error('That username is reserved. Choose another username.');e.statusCode=409;throw e;}
  if(!validPassword(password)){const e=new Error('Password must be between 8 and 128 characters.');e.statusCode=400;throw e;}
  const ipHash=createHash('sha256').update(clientIp(event)).digest('hex');
  await enforceRateLimit(`register-ip:${ipHash}`,10,900);
  const pool=getPool();
  const [existing]=await pool.execute('SELECT user_id FROM users WHERE username=? LIMIT 1',[username]);
  if(existing.length){const e=new Error('Username already exists. Choose another one.');e.statusCode=409;throw e;}
  const passwordHash=await hashPassword(password);
  const result=await withTransaction(async connection=>{
    const [insert]=await connection.execute(
      "INSERT INTO users(full_name,username,email,password_hash,user_role) VALUES(?,?,NULL,?,'USER')",
      [fullName,username,passwordHash]);
    const userId=insert.insertId;
    await connection.execute('INSERT IGNORE INTO wallets(user_id,balance) VALUES(?,0)',[userId]);
    if(INITIAL_CASH>0){
      await connection.execute('UPDATE wallets SET balance=? WHERE user_id=?',[INITIAL_CASH,userId]);
      const [wallet]=await connection.execute('SELECT wallet_id FROM wallets WHERE user_id=?',[userId]);
      await connection.execute('INSERT INTO wallet_transactions(wallet_id,txn_type,amount) VALUES(?,\'DEPOSIT\',?)',[wallet[0].wallet_id,INITIAL_CASH]);
    }
    const token=await createSession(connection,userId);
    const [rows]=await connection.execute('SELECT user_id,full_name,username,email,user_role FROM users WHERE user_id=?',[userId]);
    return {token,user:rows[0]};
  });
  return json(201,{user:publicUser(result.user)},{'Set-Cookie':sessionCookie(result.token)});
}

async function login(event){
  const pool=getPool();
  await pool.execute('DELETE FROM auth_sessions WHERE expires_at <= UTC_TIMESTAMP()');
  const body=readBody(event);
  const username=String(body.username||'').trim().toLowerCase();
  const password=body.password;
  if(!validUsername(username)||typeof password!=='string'||!password){
    const e=new Error('Enter your username and password.');e.statusCode=400;throw e;
  }
  const ipHash=createHash('sha256').update(clientIp(event)).digest('hex');
  await enforceRateLimit(`login:${username}:${ipHash}`,10,900);
  await enforceRateLimit(`login-user:${username}`,25,3600);
  await enforceRateLimit(`login-ip:${ipHash}`,50,900);

  let userRows=[];
  if(username==='admin@cribly'){
    const configured=process.env.CRIBLY_MASTER_PASSWORD;
    if(!configured||configured.length<16){
      const e=new Error('Admin login is not configured. Set CRIBLY_MASTER_PASSWORD on the server.');e.statusCode=503;throw e;
    }
    if(!safeEqualSecret(password,configured)){
      const e=new Error('Invalid username or password.');e.statusCode=401;throw e;
    }
    const token=await withTransaction(async connection=>{
      const [existing]=await connection.execute(
        'SELECT user_id FROM users WHERE username=? LIMIT 1 FOR UPDATE',['admin@cribly']);
      let userId;
      if(existing.length){
        userId=existing[0].user_id;
        await connection.execute("UPDATE users SET full_name='Cribly Admin',user_role='ADMIN' WHERE user_id=?",[userId]);
        await connection.execute('INSERT IGNORE INTO wallets(user_id,balance) VALUES(?,0)',[userId]);
      }else{
        const temporaryHash=await hashPassword(randomBytes(32).toString('hex'));
        const [insert]=await connection.execute(
          "INSERT INTO users(full_name,username,email,password_hash,user_role) VALUES('Cribly Admin','admin@cribly',NULL,?,'ADMIN')",
          [temporaryHash]);
        userId=insert.insertId;
        await connection.execute('INSERT IGNORE INTO wallets(user_id,balance) VALUES(?,0)',[userId]);
        if(INITIAL_CASH>0){
          await connection.execute('UPDATE wallets SET balance=? WHERE user_id=?',[INITIAL_CASH,userId]);
          const [wallet]=await connection.execute('SELECT wallet_id FROM wallets WHERE user_id=?',[userId]);
          await connection.execute('INSERT INTO wallet_transactions(wallet_id,txn_type,amount) VALUES(?,\'DEPOSIT\',?)',[wallet[0].wallet_id,INITIAL_CASH]);
        }
      }
      return createSession(connection,userId);
    });
    [userRows]=await pool.execute('SELECT user_id,full_name,username,email,user_role FROM users WHERE username=? LIMIT 1',['admin@cribly']);
    return json(200,{user:publicUser(userRows[0])},{'Set-Cookie':sessionCookie(token)});
  }

  [userRows]=await pool.execute(
    'SELECT user_id,full_name,username,email,user_role,password_hash FROM users WHERE username=? LIMIT 1',[username]);
  if(!userRows.length||!(await verifyPassword(password,userRows[0].password_hash))){
    const e=new Error('Invalid username or password.');e.statusCode=401;throw e;
  }
  const token=await withTransaction(async connection=>createSession(connection,userRows[0].user_id));
  return json(200,{user:publicUser(userRows[0])},{'Set-Cookie':sessionCookie(token)});
}
async function logout(event){
  const raw=cookieValue(event,'cribly_session');
  if(raw){
    const hash=createHash('sha256').update(raw).digest('hex');
    await getPool().execute('DELETE FROM auth_sessions WHERE session_hash=?',[hash]);
  }
  return json(200,{message:'Logged out.'},{'Set-Cookie':clearSessionCookie()});
}
async function me(event){
  try { const user=await requireUser(event); return json(200,{user:publicUser(user)}); }
  catch(error){if(error.statusCode===401)return json(200,{user:null});throw error;}
}
async function bootstrap(event){
  const user=await requireUser(event),pool=getPool();
  const [[wallets],[holdings],[watchlist],[tradeRows],[walletRows]]=await Promise.all([
    pool.execute('SELECT balance FROM wallets WHERE user_id=?',[user.user_id]),
    pool.execute(`SELECT s.symbol,h.quantity,h.avg_buy_price FROM holdings h JOIN stocks s ON s.stock_id=h.stock_id WHERE h.user_id=? ORDER BY s.symbol`,[user.user_id]),
    pool.execute(`SELECT s.symbol FROM watchlist w JOIN stocks s ON s.stock_id=w.stock_id WHERE w.user_id=? ORDER BY w.added_on DESC`,[user.user_id]),
    pool.execute(`SELECT t.trade_id,t.trade_type,t.quantity,t.price,t.trade_date,s.symbol FROM trades t JOIN stocks s ON s.stock_id=t.stock_id WHERE t.user_id=? ORDER BY t.trade_date DESC,t.trade_id DESC LIMIT 500`,[user.user_id]),
    pool.execute(`SELECT wt.wallet_txn_id,wt.txn_type,wt.amount,wt.txn_date FROM wallet_transactions wt JOIN wallets w ON w.wallet_id=wt.wallet_id WHERE w.user_id=? ORDER BY wt.txn_date DESC,wt.wallet_txn_id DESC LIMIT 500`,[user.user_id]),
  ]);
  const transactions=[
    ...tradeRows.map(row=>({id:`TR-${row.trade_id}`,symbol:row.symbol,type:row.trade_type,qty:Number(row.quantity),price:Number(row.price),time:new Date(row.trade_date).toISOString(),status:'Completed'})),
    ...walletRows.map(row=>({id:`WAL-${row.wallet_txn_id}`,symbol:'WALLET',type:row.txn_type==='WITHDRAW'?'WITHDRAWAL':'DEPOSIT',qty:1,price:Number(row.amount),time:new Date(row.txn_date).toISOString(),status:'Demo',note:'Simulated wallet transaction'})),
  ].sort((a,b)=>new Date(b.time)-new Date(a.time));
  return json(200,{cashBalance:Number(wallets[0]?.balance||0),
    portfolio:holdings.map(row=>({symbol:row.symbol,shares:Number(row.quantity),avgPrice:Number(row.avg_buy_price)})),
    watchlist:watchlist.map(row=>row.symbol),transactions});
}
async function updateWatchlist(event){
  const user=await requireUser(event),body=readBody(event),symbol=String(body.symbol||'').toUpperCase();
  if(!/^[A-Z.]{1,10}$/.test(symbol)){const e=new Error('Invalid stock symbol.');e.statusCode=400;throw e;}
  const pool=getPool(),verb=method(event);
  const [stocks]=await pool.execute('SELECT stock_id FROM stocks WHERE symbol=?',[symbol]);
  if(!stocks.length){const e=new Error('Stock not found.');e.statusCode=404;throw e;}
  if(verb==='POST'){
    await pool.execute('INSERT IGNORE INTO watchlist(user_id,stock_id) VALUES(?,?)',[user.user_id,stocks[0].stock_id]);
  }else if(verb==='DELETE'){
    await pool.execute('DELETE FROM watchlist WHERE user_id=? AND stock_id=?',[user.user_id,stocks[0].stock_id]);
  }else{const e=new Error('Method not allowed.');e.statusCode=405;throw e;}
  return json(200,{message:'Watchlist updated.'});
}
async function walletTransaction(event){
  const user=await requireUser(event),body=readBody(event);
  const mode=String(body.mode||'').toLowerCase(),rawAmount=Number(body.amount);
  if(!['deposit','withdraw'].includes(mode)||!Number.isFinite(rawAmount)||rawAmount<=0||rawAmount>1000000){
    const e=new Error('Enter a valid deposit or withdrawal amount.');e.statusCode=400;throw e;
  }
  const amount=Math.round(rawAmount*100)/100;
  if(amount<=0){const e=new Error('Amount must be at least 0.01.');e.statusCode=400;throw e;}
  await withTransaction(async connection=>{
    const [rows]=await connection.execute('SELECT wallet_id,balance FROM wallets WHERE user_id=? FOR UPDATE',[user.user_id]);
    if(!rows.length){const e=new Error('Wallet not found.');e.statusCode=404;throw e;}
    const balance=Number(rows[0].balance);
    if(mode==='withdraw'&&balance<amount){const e=new Error('Insufficient wallet balance.');e.statusCode=400;throw e;}
    const next=mode==='deposit'?balance+amount:balance-amount;
    await connection.execute('UPDATE wallets SET balance=? WHERE wallet_id=?',[next,rows[0].wallet_id]);
    await connection.execute('INSERT INTO wallet_transactions(wallet_id,txn_type,amount) VALUES(?,?,?)',[rows[0].wallet_id,mode==='deposit'?'DEPOSIT':'WITHDRAW',amount]);
  });
  return json(200,{message:'Simulated wallet transaction recorded.'});
}
async function executeTrade(event){
  const user=await requireUser(event),body=readBody(event);
  const symbol=String(body.symbol||'').toUpperCase(),type=String(body.type||'').toUpperCase(),qty=Number(body.qty);
  if(!/^[A-Z.]{1,10}$/.test(symbol)||!['BUY','SELL'].includes(type)||!Number.isInteger(qty)||qty<1||qty>100000){
    const e=new Error('Enter a valid stock, trade type and whole-share quantity.');e.statusCode=400;throw e;
  }
  const trade=await withTransaction(async connection=>{
    const [stocks]=await connection.execute('SELECT stock_id,current_price FROM stocks WHERE symbol=? FOR UPDATE',[symbol]);
    if(!stocks.length){const e=new Error('Stock not found.');e.statusCode=404;throw e;}
    const stock=stocks[0],price=Number(stock.current_price),total=price*qty;
    const [wallets]=await connection.execute('SELECT wallet_id,balance FROM wallets WHERE user_id=? FOR UPDATE',[user.user_id]);
    if(!wallets.length){const e=new Error('Wallet not found.');e.statusCode=404;throw e;}
    const balance=Number(wallets[0].balance);
    const [holdingRows]=await connection.execute('SELECT quantity,avg_buy_price FROM holdings WHERE user_id=? AND stock_id=? FOR UPDATE',[user.user_id,stock.stock_id]);
    const holding=holdingRows[0];
    if(type==='BUY'){
      if(balance<total){const e=new Error('Insufficient wallet balance.');e.statusCode=400;throw e;}
      const newQty=(holding?Number(holding.quantity):0)+qty;
      const avg=holding?((Number(holding.quantity)*Number(holding.avg_buy_price)+total)/newQty):price;
      await connection.execute('UPDATE wallets SET balance=balance-? WHERE wallet_id=?',[total,wallets[0].wallet_id]);
      if(holding) await connection.execute('UPDATE holdings SET quantity=?,avg_buy_price=? WHERE user_id=? AND stock_id=?',[newQty,avg,user.user_id,stock.stock_id]);
      else await connection.execute('INSERT INTO holdings(user_id,stock_id,quantity,avg_buy_price) VALUES(?,?,?,?)',[user.user_id,stock.stock_id,qty,price]);
    }else{
      if(!holding||Number(holding.quantity)<qty){const e=new Error('You do not own enough shares to complete this sale.');e.statusCode=400;throw e;}
      await connection.execute('UPDATE wallets SET balance=balance+? WHERE wallet_id=?',[total,wallets[0].wallet_id]);
      const remaining=Number(holding.quantity)-qty;
      if(remaining===0) await connection.execute('DELETE FROM holdings WHERE user_id=? AND stock_id=?',[user.user_id,stock.stock_id]);
      else await connection.execute('UPDATE holdings SET quantity=? WHERE user_id=? AND stock_id=?',[remaining,user.user_id,stock.stock_id]);
    }
    const [insert]=await connection.execute('INSERT INTO trades(user_id,stock_id,trade_type,quantity,price) VALUES(?,?,?,?,?)',[user.user_id,stock.stock_id,type,qty,price]);
    return {id:insert.insertId,symbol,type,qty,price};
  });
  return json(200,{trade});
}
async function marketQuotes(){
  const pool=getPool(),apiKey=process.env.FINNHUB_API_KEY;
  let shouldFetch=Boolean(apiKey);
  if(apiKey){
    shouldFetch=await withTransaction(async connection=>{
      const [state]=await connection.execute('SELECT last_attempt_at FROM market_data_state WHERE state_id=1 FOR UPDATE');
      const last=state[0]?.last_attempt_at;
      if(last && Date.now()-new Date(last).getTime()<60000) return false;
      await connection.execute('UPDATE market_data_state SET last_attempt_at=UTC_TIMESTAMP() WHERE state_id=1');
      return true;
    });
  }
  if(shouldFetch){
    const [symbols]=await pool.execute('SELECT symbol FROM stocks ORDER BY symbol');
    const settled=await Promise.allSettled(symbols.map(async row=>{
      const response=await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(row.symbol)}&token=${encodeURIComponent(apiKey)}`);
      if(!response.ok) throw new Error('Quote unavailable');
      const quote=await response.json();
      if(!Number.isFinite(quote.c)||quote.c<=0) throw new Error('Quote unavailable');
      return {symbol:row.symbol,price:Number(quote.c.toFixed(2)),change:Number.isFinite(quote.dp)?Number(quote.dp.toFixed(2)):0};
    }));
    const live=settled.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
    if(live.length){
      await withTransaction(async connection=>{
        for(const quote of live){
          await connection.execute('UPDATE stocks SET current_price=?,day_change_pct=? WHERE symbol=?',[quote.price,quote.change,quote.symbol]);
        }
        await connection.execute('UPDATE market_data_state SET last_success_at=UTC_TIMESTAMP() WHERE state_id=1');
      });
    }
  }
  const [rows]=await pool.execute(`SELECT s.symbol,s.company_name AS name,sc.sector_name AS sector,
    s.current_price AS price,s.day_change_pct AS \`change\`
    FROM stocks s JOIN sectors sc ON sc.sector_id=s.sector_id ORDER BY s.symbol`);
  const [state]=await pool.execute('SELECT last_success_at FROM market_data_state WHERE state_id=1');
  const recentlyLive=Boolean(state[0]?.last_success_at && Date.now()-new Date(state[0].last_success_at).getTime()<5*60*1000);
  const source=recentlyLive?'live':'demo';
  return json(200,{stocks:rows.map(r=>({...r,price:Number(r.price),change:Number(r.change)})),source,
    message:recentlyLive?'Live market quote snapshot (cached for up to 60 seconds).':'Database fallback prices. Configure FINNHUB_API_KEY for live quotes.'});
}
async function marketNews(event){
  const key=process.env.FINNHUB_API_KEY;
  if(!key) return json(200,{articles:[],source:'unavailable',message:'Market news is unavailable until FINNHUB_API_KEY is configured.'});
  const requested=String(event.queryStringParameters?.symbols||'AAPL,MSFT,NVDA,AMZN,GOOGL,TSLA').split(',').map(s=>s.trim().toUpperCase()).filter(s=>STOCK_SYMBOLS.includes(s)).slice(0,6);
  const today=new Date(),to=today.toISOString().slice(0,10),from=new Date(today.getTime()-7*86400000).toISOString().slice(0,10);
  const settled=await Promise.allSettled(requested.map(async symbol=>{
    const response=await fetch(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&token=${encodeURIComponent(key)}`);
    if(!response.ok) throw new Error('News unavailable');
    const payload=await response.json();
    return Array.isArray(payload)?payload.filter(item=>item.headline&&item.url).map(item=>({
      id:item.id??`${symbol}-${item.datetime}-${item.headline}`,headline:item.headline,summary:item.summary??'',
      source:item.source??'Company news',url:item.url,image:item.image??'',
      datetime:Number(item.datetime)?Number(item.datetime)*1000:null,related:symbol,
    })):[];
  }));
  const articles=settled.flatMap(r=>r.status==='fulfilled'?r.value:[]);
  const unique=[...new Map(articles.map(a=>[a.url,a])).values()].sort((a,b)=>(b.datetime??0)-(a.datetime??0)).slice(0,12);
  return json(200,{articles:unique,source:unique.length?'live':'unavailable',message:unique.length?'Company-specific headlines for tracked stocks.':'No stock-specific headlines are available right now.'});
}

async function marketCandles(event){
  const symbol=String(event.queryStringParameters?.symbol||'').toUpperCase();
  const timeframe=String(event.queryStringParameters?.timeframe||'5D').toUpperCase();
  if(!STOCK_SYMBOLS.includes(symbol)){const e=new Error('Unknown stock symbol.');e.statusCode=400;throw e;}
  const ranges={
    '1D':{yahooRange:'1d',interval:'5m',resolution:'5',seconds:86400},
    '3D':{yahooRange:'5d',interval:'15m',resolution:'15',seconds:3*86400},
    '5D':{yahooRange:'5d',interval:'15m',resolution:'15',seconds:5*86400},
    '1M':{yahooRange:'1mo',interval:'60m',resolution:'60',seconds:30*86400},
    '1Y':{yahooRange:'1y',interval:'1d',resolution:'D',seconds:365*86400},
    'ALL':{yahooRange:'5y',interval:'1wk',resolution:'W',seconds:5*365*86400},
  };
  const range=ranges[timeframe]||ranges['5D'];
  let yahooError='Historical chart provider unavailable.';
  try{
    const url=`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range.yahooRange}&interval=${range.interval}&includePrePost=false`;
    const response=await fetch(url,{headers:{Accept:'application/json'}});
    if(!response.ok) throw new Error(`Yahoo chart request failed (${response.status}).`);
    const payload=await response.json(),result=payload?.chart?.result?.[0];
    const timestamps=result?.timestamp||[],quote=result?.indicators?.quote?.[0];
    if(!quote||!timestamps.length) throw new Error('Yahoo returned no candle data.');
    const candles=timestamps.map((time,index)=>({time:time*1000,open:quote.open?.[index],high:quote.high?.[index],low:quote.low?.[index],close:quote.close?.[index],volume:quote.volume?.[index]??0}))
      .filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));
    if(candles.length) return json(200,{candles,source:'yahoo'});
    throw new Error('Yahoo returned no usable candles.');
  }catch(error){yahooError=error instanceof Error?error.message:yahooError;}
  const key=process.env.FINNHUB_API_KEY;
  if(key){
    const to=Math.floor(Date.now()/1000),from=to-range.seconds;
    const url=`https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(symbol)}&resolution=${range.resolution}&from=${from}&to=${to}&token=${encodeURIComponent(key)}`;
    const response=await fetch(url,{headers:{Accept:'application/json'}});
    if(response.ok){
      const payload=await response.json();
      if(payload.s==='ok'&&Array.isArray(payload.c)&&payload.c.length){
        const candles=payload.c.map((close,index)=>({time:payload.t[index]*1000,open:payload.o[index],high:payload.h[index],low:payload.l[index],close,volume:payload.v?.[index]??0}))
          .filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));
        if(candles.length) return json(200,{candles,source:'finnhub'});
      }
    }
  }
  const error=new Error(`${yahooError} Finnhub historical data may be unavailable on your plan.`);
  error.statusCode=502;
  throw error;
}

async function health(){
  const pool=getPool();
  const [db]=await pool.query('SELECT DATABASE() AS database_name, VERSION() AS mysql_version');
  const required=['users','wallets','stocks','sectors','holdings','trades','watchlist','wallet_transactions','audit_log','auth_sessions','auth_rate_limits','market_data_state'];
  const [tables]=await pool.execute(
    `SELECT TABLE_NAME AS table_name FROM information_schema.tables WHERE table_schema=DATABASE()`
  );
  const names=new Set(tables.map(r=>String(r.table_name??r.TABLE_NAME??'').toLowerCase()));
  const missing=required.filter(name=>!names.has(name.toLowerCase()));
  const [stockCount]=await pool.query('SELECT COUNT(*) AS count FROM stocks');
  const [triggerRows]=await pool.execute(
    `SELECT TRIGGER_NAME AS trigger_name FROM information_schema.triggers
     WHERE trigger_schema=DATABASE() AND trigger_name='trg_users_after_insert'`
  );
  const [usernameColumn]=await pool.execute(
    `SELECT COLUMN_NAME AS column_name FROM information_schema.columns
     WHERE table_schema=DATABASE() AND table_name='users' AND column_name='username'`
  );
  const stockTotal=Number(stockCount[0].count),triggerPresent=triggerRows.length>0,hasUsername=usernameColumn.length>0;
  const ready=missing.length===0&&stockTotal>=20&&triggerPresent&&hasUsername;
  return json(ready?200:503,{status:ready?'ok':'needs_migration',database:db[0].database_name,
    mysqlVersion:db[0].mysql_version,stockCount:stockTotal,walletTriggerPresent:triggerPresent,
    usernameColumnPresent:hasUsername,missingTables:missing,masterLoginConfigured:Boolean(process.env.CRIBLY_MASTER_PASSWORD&&process.env.CRIBLY_MASTER_PASSWORD.length>=16),
    marketDataConfigured:Boolean(process.env.FINNHUB_API_KEY)});
}

export async function handler(event){
  try{
    const path=routePath(event),verb=method(event);
    if(verb==='OPTIONS') return json(204,{});
    if(path==='/health'&&verb==='GET') return await health();
    if(path==='/auth/register'&&verb==='POST'){assertSameOrigin(event);return await register(event);}
    if(path==='/auth/login'&&verb==='POST'){assertSameOrigin(event);return await login(event);}
    if(path==='/auth/logout'&&verb==='POST'){assertSameOrigin(event);return await logout(event);}
    if(path==='/auth/me'&&verb==='GET') return await me(event);
    if(path==='/account/bootstrap'&&verb==='GET') return await bootstrap(event);
    if(path==='/watchlist'&&(verb==='POST'||verb==='DELETE')){assertSameOrigin(event);return await updateWatchlist(event);}
    if(path==='/wallet/transaction'&&verb==='POST'){assertSameOrigin(event);return await walletTransaction(event);}
    if(path==='/trades'&&verb==='POST'){assertSameOrigin(event);return await executeTrade(event);}
    if(path==='/market/quotes'&&verb==='GET') return await marketQuotes();
    if(path==='/market/candles'&&verb==='GET') return await marketCandles(event);
    if(path==='/market/news'&&verb==='GET') return await marketNews(event);
    return json(404,{message:'API endpoint not found.'});
   }catch(error){
    if(error?.code==='ER_DUP_ENTRY'){error.statusCode=409;error.message='That username already exists. Choose another one.';}
    return handleError(error);
  }
}
