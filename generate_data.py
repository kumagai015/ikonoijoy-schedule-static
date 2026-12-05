from get_schedule import get_schedule
from datetime import date as dt
import json
import os

today = dt.today()
year = today.year
month = today.month

def prev_next(year, month):
    if month == 1:
        prev_year = year -1
        prev_month = 12
    else:
        prev_year = year
        prev_month = month - 1

    if month == 12:
        next_year = year + 1
        next_month = 1
    else:
        next_year = year
        next_month = month + 1

    months = [
        (prev_year, prev_month),
        (year, month),
        (next_year, next_month)
    ]

    return months

def schedule(year, month):
    equal = get_schedule(year, month, "equal")
    not_equal = get_schedule(year, month, "not_equal")
    nearly_equal = get_schedule(year, month, "nearly_equal")

    merged_schedules = {}

    for schedule in equal:
        day = schedule["date"]
        merged_schedules[day] = schedule

    for schedule in not_equal:
        day = schedule["date"]
        merged_schedules[day]["events"].extend(schedule["events"])

    for schedule in nearly_equal:
        day = schedule["date"]
        merged_schedules[day]["events"].extend(schedule["events"])

    return merged_schedules

months = prev_next(year, month)

for y, m in months:

    data = schedule(y, m)

    os.makedirs("data", exist_ok=True)

    filename = f"data/{y}-{m:02d}.json"

    with open(filename, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=4)

