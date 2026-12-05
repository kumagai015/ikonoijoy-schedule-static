import requests
from bs4 import BeautifulSoup
from datetime import date as dt
from urllib.parse import urljoin

def get_schedule(year, month, group):

    group_urls = {
        "equal": f"https://equal-love.jp/schedule/calender/{year}/{month}/?cat=L_ALL,live02,live03,live04,live05,live06,live07",
        "not_equal": f"https://not-equal-me.jp/schedule/calender/{year}/{month}/?cat=L_ALL,live02,live03,live04,live05,live06,live07",
        "nearly_equal": f"https://nearly-equal-joy.jp/schedule/calender/{year}/{month}/?cat=L_ALL,live02,live03,live04,live05,live06,live07"
    }

    group_url = group_urls[group]


    print(group_url)
    response = requests.get(group_url)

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
                "group": group,
                "category": category.get_text(strip=True),
                "title": title.get_text(strip=True),
                "url": urljoin(group_url, href)
                })

        schedules.append({
            "year": year,
            "month": month,
            "date": day,
            "weekday": weekday,
            "events": events
            })

    return schedules
