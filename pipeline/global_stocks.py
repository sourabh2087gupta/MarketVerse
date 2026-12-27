"""Fixed US-listed research sample. The first symbol supplies the trading calendar."""
from .download import download
from concurrent.futures import ThreadPoolExecutor

US = ["AAPL","MSFT","NVDA","AMZN","META","GOOGL","TSLA","AVGO","ORCL","AMD",
      "IBM","CRM","ADBE","QCOM","INTC","CSCO","NFLX","DIS","UBER","SHOP",
      "JPM","V","MA","BAC","BRK-B","WMT","COST","KO","PEP","MCD",
      "NKE","JNJ","PFE","UNH","LLY","XOM","CVX","CAT","GE","BA",
      "TM","SONY","TSM","INFY","HDB","WIT","SAP","ASML","NVO","AZN"]


def refresh_us():
    with ThreadPoolExecutor(4) as pool:
        missing=[s for s,ok in zip(US,pool.map(download,US)) if not ok]
    print("US data",len(US)-len(missing),"missing",missing,flush=True)
    return missing


if __name__=="__main__":
    refresh_us()
