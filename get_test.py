import requests
from bs4 import BeautifulSoup
from datetime import date as dt

def get_schedule(year, month):
    url = f"https://nearly-equal-joy.jp/schedule/calender/{year}/{month}/?cat=L_ALL,live02,live03,live04,live05,live06,live07"

    print(url)
    response = requests.get(url)

    soup = BeautifulSoup(response.text, "html.parser")

    html = soup.prettify()

    year = soup.find("span", class_="year").get_text(strip=True)
    month = soup.find("span", class_="month").get_text(strip=True)

    year = int(year)
    month = int(month)
    weekdays = ["月", "火", "水", "木", "金", "土", "日"]

    schedules = []

    cells = soup.find_all("div", class_="cell")

    for cell in cells:
        date = cell.find("span", class_="date")
        day = date.get_text(strip=True)
        #　日付が空ならスキップ
        if day == "":
            continue
        links = cell.find_all("a")

        if day:
            weekday = weekdays[dt(year, month, int(day)).weekday()]

        else:
            weekday = ""


        events = []

        for link in links:
            title = link.find("span", class_="tit")
            category = link.find("span", class_="cat")
            href = link.get("href")

            events.append({
                "category": category.get_text(strip=True),
                "title": title.get_text(strip=True),
                "url": "https://nearly-equal-joy.jp" + href
                })

        schedules.append({
            "year": year,
            "month": month,
            "date": day,
            "weekday": weekday,
            "events": events
            })

    return schedules

print(get_schedule(2026, 12))
