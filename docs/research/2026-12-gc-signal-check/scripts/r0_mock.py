# Mock of the two fapi endpoints + exchangeInfo. MODE: ok | 429 | 418 | weight | retry | spotinfo | 403
import http.server, json, sys, time, urllib.parse
H=3600000; MODE=sys.argv[1]; PORT=int(sys.argv[2]); SHIFT=None; N=[0]
class Hd(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        global SHIFT
        N[0]+=1
        now=time.time()*1000
        if SHIFT is None: SHIFT=((int(now//H)+1)*H-3000)-now
        srv=now+SHIFT
        u=urllib.parse.urlparse(self.path); q=dict(urllib.parse.parse_qsl(u.query))
        code=200; hdr={'X-MBX-USED-WEIGHT-1M':'40'}
        if u.path=='/fapi/v1/exchangeInfo':
            ct='' if MODE=='spotinfo' else 'PERPETUAL'
            body={'serverTime':int(srv),'rateLimits':[{'rateLimitType':'REQUEST_WEIGHT','interval':'MINUTE','intervalNum':1,'limit':2400}],
                  'symbols':[{'symbol':s,'contractType':ct} for s in ('BTCUSDT','ETHUSDT','XRPUSDT')]}
        elif u.path=='/fapi/v1/time': body={'serverTime':int(srv)}
        elif u.path=='/fapi/v1/klines':
            ot=int(q['startTime']); close=ot+(H if q['interval']=='1h' else 4*H); sec=(srv-close)/1000
            c='100.5' if sec<2 else '100.7'; n=10 if sec<2 else 12
            body=[[ot,'100','101','99',c,'5',close-1,'500',n,'2','200','0'],[close,'1','1','1','1','0',close+H-1,'0',0,'0','0','0']]
        else: code=404; body={'code':-1}
        if N[0]>=8:   # trigger the failure mode after a few requests
            if MODE in ('429','418','403'): code=int(MODE); body={'code':-1003,'msg':'rate'}
            if MODE=='weight': hdr['X-MBX-USED-WEIGHT-1M']='1300'
            if MODE=='retry': hdr['Retry-After']='30'
        b=json.dumps(body).encode(); self.send_response(code)
        for k,v in hdr.items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(b)
http.server.HTTPServer(('127.0.0.1',PORT),Hd).serve_forever()
