"""Optional smoke test. Run the server first, then python tests/browser.py."""

import os
import shutil

from playwright.sync_api import expect, sync_playwright


def run(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(
        os.getenv("JUNCTION_URL", "http://127.0.0.1:3000"), wait_until="networkidle"
    )
    find = page.locator
    expect(find("#overview")).to_be_visible()
    expect(find("#curve svg polyline")).to_have_count(2)
    expect(find("#junctionFigure svg")).to_be_visible()
    with page.expect_download() as download:
        find("#dataLink").click()
    assert '"benchmark"' in download.value.path().read_text()
    find('.resources a[href="#simulator"]').click()
    expect(find("#time")).to_have_text("02:00")
    expect(find(".metric")).to_have_count(4)
    find("#speed button").last.click()
    find("#run").click()
    expect(find("#time")).not_to_have_text("02:00")
    find("#run").click()
    expect(find("#status")).to_have_text("Paused")
    find("#reset").click()
    expect(find("#time")).to_have_text("00:00")
    find("#seek").press("End")
    expect(find("#status")).to_have_text("Complete")
    find("#seek").press("ArrowLeft")
    find("#run").click()
    expect(find("#status")).to_have_text("Complete")
    find("#expand").click()
    expect(find("#fullscreenPlay")).to_be_visible()
    find("#fullscreenPlay").click()
    expect(find("#status")).to_have_text("Running")
    find("#expand").click()
    find("#reset").click()
    for policy in ["dqn", "fixed", "actuated", "tree", "ppo"]:
        find("#policy").select_option(policy)
        expect(find("#run")).to_be_enabled()
        assert (
            find("#series span").first.inner_text()
            == find("#policy option:checked").inner_text()
        )
    find("#scenario").select_option("surge")
    expect(find("#run")).to_be_enabled()
    find("#volume").press("ArrowRight")
    expect(find("#rate")).to_have_text("4,300 veh/h")
    find("#seed").click()
    expect(find("#seed")).to_contain_text("Seed 42")
    for selector, count in [("#export", 901), ("#results", 641)]:
        if selector == "#results":
            find('nav a[href="#benchmarks"]').click()
            find('[data-scenario="evening"]').click()
            expect(find("tbody tr")).to_have_count(5)
        with page.expect_download() as capture:
            find(selector).click()
        assert len(capture.value.path().read_text().splitlines()) == count
    find('nav a[href="#simulator"]').click()
    find("#guide").click()
    expect(find("#help")).to_be_visible()
    page.keyboard.press("Escape")
    for width in [320, 390, 768, 900, 1440]:
        page.set_viewport_size({"width": width, "height": 840})
        for tab in ["overview", "simulator", "training", "benchmarks"]:
            find(f'nav a[href="#{tab}"]').click()
            expect(find("#" + tab)).to_be_visible()
            assert page.evaluate("document.body.scrollWidth <= innerWidth"), (
                width,
                tab,
            )
    assert not errors, errors
    print("Playback, controls, CSV exports and responsive navigation passed.")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser)
        browser.close()
