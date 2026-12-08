# Mock of fapi /time, /klines, /exchangeInfo for r0_probe.py tests. Usage: mock.py MODE PORT [COUNTFILE]
# Kline rows are OHLC-consistent (high 120 / low 90 cover every close the modes produce).
import http.server, json, sys, time, urllib.parse
H=3600000; MODE=sys.argv[1]; PORT=int(sys.argv[2]); COUNT=sys.argv[3] if len(sys.argv)>3 else None; SHIFT=None; N=[0]; TIMEN=[0]; SLEPT=[]
class Hd(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        global SHIFT
        N[0]+=1
        if COUNT: open(COUNT,'w').write(str(N[0]))
        now=time.time()*1000
        if SHIFT is None: SHIFT=((int(now//H)+1)*H-2000)-now        # the hourly close is 2 s after the first request
        srv=now+SHIFT
        u=urllib.parse.urlparse(self.path); q=dict(urllib.parse.parse_qsl(u.query))
        code=200; hdr={'X-MBX-USED-WEIGHT-1M':'40'}
        if u.path=='/fapi/v1/exchangeInfo':
            ct='' if MODE=='spotinfo' else 'PERPETUAL'
            rl=[] if MODE=='exinfo_nolimit' else [{'rateLimitType':'REQUEST_WEIGHT','interval':'MINUTE','intervalNum':1,'limit':2400}]
            body={'serverTime':int(srv),'rateLimits':rl,'symbols':[{'symbol':s,'contractType':ct} for s in ('BTCUSDT','ETHUSDT','XRPUSDT')]}
            if MODE=='exinfo_500': code=500; body={'code':-1000}
        elif u.path=='/fapi/v1/time':
            TIMEN[0]+=1; body={'serverTime':int(srv)}
            if MODE=='time_fail' and TIMEN[0] in (5,7): code=500; body={'code':-1000}
            if MODE=='time_skew_early' and TIMEN[0]==6: body={'serverTime':int(srv)-2000}   # server clock read 2 s behind
            hs=(srv-(int(srv//H)*H if srv%H<H/2 else (int(srv//H)+1)*H))/1000      # seconds after the nearest hourly close
            if MODE=='time_uncertain' and 6<=hs<6.5 and not SLEPT: SLEPT.append(1); self.slow_after=1.6   # /time answers 1.6 s late
        elif u.path=='/fapi/v1/klines':
            ot=int(q['startTime']); close=ot+(H if q['interval']=='1h' else 4*H); sec=(srv-close)/1000
            if MODE=='change_at_ref': c='%.1f'%(100+int(sec)); n=10+int(sec)              # changes every second, past the reference
            elif MODE=='plateau': c,n=('100.5',10) if sec<5 else ('100.7',12)          # stable 0..5 s, then changes
            else: c,n=('100.5',10) if sec<2 else ('100.7',12)
            rows=[[ot,'100','120','90',c,'5',close-1,'500',n,'2','200','0'],[close,'1','1','1','1','0',close+H-1,'0',0,'0','0','0']]
            if MODE=='kline_missing' and 3<=sec<4: rows=rows[1:]
            if MODE=='kline_delay' and 4<=sec<4.6: time.sleep(3.5)        # one kline 3.5 s round trip
            if MODE=='slow': time.sleep(0.6)                                   # every kline 0.6 s round trip
            if MODE=='only_ref' and sec<9.5: rows=rows[1:]                    # target candle only in the reference read
            body=rows
        else: code=404; body={'code':-1}
        if N[0]>=8:
            if MODE in ('429','418','403'): code=int(MODE); body={'code':-1003}
            if MODE=='5xx': code=502; body={'code':-1}
            if MODE=='weight_high': hdr['X-MBX-USED-WEIGHT-1M']='1300'
            if MODE=='weight_missing': hdr.pop('X-MBX-USED-WEIGHT-1M')
            if MODE=='weight_bad': hdr['X-MBX-USED-WEIGHT-1M']='abc'
            if MODE=='retry': hdr['Retry-After']='30'
        if getattr(self,'slow_after',0): time.sleep(self.slow_after)   # stamp taken, reply delayed: wide offset interval
        b=json.dumps(body).encode(); self.send_response(code)
        for k,v in hdr.items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(b)
http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Hd).serve_forever()
