from pkg.helpers import greet
import requests


def run():
    print(greet("world"))
    return requests.get("https://example.com")
