"""Match exchange reports against current equity instruments. Keep venues separate."""
import csv
import json
import gzip
from datetime import date
import duckdb
import pandas as pd
from .exchange import (SME_URL, BSE_URL, CACHE, BSE_GROUPS, request, save,
                       sessions, report_path, get_reports)
from .download import group_lookup, roster

SME = CACHE/"smelist.csv"
BSE = CACHE/"bse-master.gz"
DAILY = CACHE/"listed.parquet"


def instruments(offline):
    if not offline:
        master = request(BSE_URL)
        if len(json.loads(gzip.decompress(master))) < 4000:
            raise ValueError("Invalid BSE list")
        save(BSE,master)
        raw=request(SME_URL)
        if b"NAME_OF_COMPANY" not in raw or raw.count(b"\n")<200:
            raise ValueError("Invalid SME list")
        save(SME,raw)
    current=roster(True,True)
    groups=group_lookup(True)
    with (CACHE/"nse.csv").open(encoding="utf-8-sig") as f:
        by_isin={r[6].strip():r[0].strip() for r in csv.reader(f) if len(r)>6}
    items={}
    with SME.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            sym=row["SYMBOL"].strip()
            if sym in current or row["SERIES"].strip() not in {"SM","ST","SZ"}:
                continue
            items[sym]=dict(symbol=sym,ticker=sym,name=row["NAME_OF_COMPANY"].strip(),
                series=row["SERIES"].strip(),exchange="NSE",sme=True,sector="NSE SME",cap="SME",
                isin=row["ISIN_NUMBER"].strip(),file=None)
    for row in json.loads(gzip.decompress(BSE.read_bytes())):
        series=row["instrument_type"]
        if row["segment"]!="BSE_EQ" or series not in BSE_GROUPS or row["isin"].startswith("INF"):
            continue
        ticker=row["trading_symbol"]
        key="BSE:"+ticker
        nse=by_isin.get(row["isin"])
        cap,sector=groups.get(nse,("Other BSE","Other BSE"))
        sme=series in {"M","MT","MS","TS"}
        items[key]=dict(symbol=key,ticker=ticker,name=current.get(nse,[row["name"]])[0],
            exchange="BSE",series=series,sme=sme,code=str(row["exchange_token"]),isin=row["isin"],
            sector="BSE SME" if sme else sector,cap="SME" if sme else cap,file=None)
    if len(items)<4200:
        raise ValueError("Incomplete exchange lists")
    return items


def aggregate(items,days):
    """Read each bulk file once. BSE uses stable numeric codes plus ISIN."""
    with duckdb.connect(config={"threads":2,"memory_limit":"780MB","preserve_insertion_order":False}) as db:
        db.register("listed",pd.DataFrame(items.values()))
        for ex in ("NSE","BSE"):
            paths=[str(report_path(ex,d)) for d in days if report_path(ex,d).exists()]
            if not paths or paths[-1]!=str(report_path(ex,days[-1])):
                raise ValueError(f"{ex} closing report pending for {days[-1]}")
            dates="strptime(trim(DATE1),'%d-%b-%Y')" if ex=="NSE" else "cast(TradDt as timestamp)"
            cols="OPEN_PRICE,HIGH_PRICE,LOW_PRICE,CLOSE_PRICE,TTL_TRD_QNTY" if ex=="NSE" else "OpnPric,HghPric,LwPric,ClsPric,TtlTradgVol"
            cast=",".join(f"try_cast({c} as DOUBLE)" for c in cols.split(","))
            join=("trim(d.SYMBOL)=i.ticker AND trim(d.SERIES) in ('SM','ST','SZ')" if ex=="NSE"
                  else "d.FinInstrmId=i.code AND d.ISIN=i.isin")
            db.execute(f"""
             CREATE TEMP TABLE {ex} AS
             SELECT i.symbol, {dates} AS trading_day, {cast}
             FROM read_csv(?, all_varchar=true,header=true,delim=',',quote='"',strict_mode=false,normalize_names=true) d
             JOIN listed i ON i.exchange='{ex}' AND {join}
             """,[paths])
        db.execute("""COPY (
            SELECT symbol, trading_day as day, o AS Open,h AS High,l AS Low,c AS Close,v AS Volume
            FROM (SELECT * FROM NSE UNION ALL SELECT * FROM BSE) t(symbol,trading_day,o,h,l,c,v)
            WHERE l>0 AND o BETWEEN l AND h AND c BETWEEN l AND h AND v>0
        ) TO '.cache/listed.parquet' (FORMAT parquet, ROW_GROUP_SIZE 30000)""")
        print(db.sql("SELECT count(*),count(distinct symbol),min(day),max(day) FROM '.cache/listed.parquet'").fetchall())


if __name__=="__main__":
    listing=instruments(True)
    print("Listed",len(listing))
    aggregate(listing,sessions())
