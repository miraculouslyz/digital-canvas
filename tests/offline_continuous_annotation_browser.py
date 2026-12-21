"""Offline Verdi annotation stays armed until explicitly exited."""
from route_drag_browser import circuit, expect, routes, run, screen


def exercise(page, mode, project):
    if mode != "offline":
        return
    page.locator("#offlineArrange").click()
    tool = page.locator("#figureTool")
    figures = page.locator("#canvas [data-figure]")
    previous_routes, previous_project = routes(page), project()

    def draw(a, b):
        page.mouse.move(*screen(page, *a))
        page.mouse.down()
        page.mouse.move(*screen(page, *b), steps=4)
        page.mouse.up()

    for count, kind in enumerate(("line", "rect", "ellipse"), 1):
        tool.select_option(kind)
        draw((290, 280), (350, 320))
        expect(tool).to_have_value(kind, timeout=1200)
        draw((300, 360), (365, 385))
        expect(figures).to_have_count(count * 2)
        page.keyboard.press("Escape")
        expect(tool).to_have_value("")
    tool.select_option("text")
    for count, value in enumerate(("first note", "second note"), 7):
        page.mouse.click(*screen(page, 320 + count, 350 + count * 4))
        edit = page.locator("#inlineTextEditor")
        expect(edit).to_be_visible()
        edit.fill(value)
        edit.press("Control+Enter")
        expect(edit).not_to_be_visible()
        expect(tool).to_have_value("text")
        expect(figures).to_have_count(count)
    page.keyboard.press("Escape")
    expect(tool).to_have_value("")
    page.locator("#offlineUndo").click()
    # Saving text and creating its box are distinct undo steps.
    page.locator("#offlineUndo").click()
    expect(figures).to_have_count(7)
    page.locator("#offlineRedo").click()
    expect(figures).to_have_count(8)
    assert routes(page) == previous_routes and project() == previous_project
    print("PASS continuous line/rectangle/ellipse/text, Escape, undo/redo, no netlist changes")


if __name__ == "__main__":
    run(circuit, exercise)
