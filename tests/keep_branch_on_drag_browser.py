from route_drag_browser import circuit,run,screen,points,routes,inspect,vertical,BRANCH,expect
def exercise(page,mode,project):
    if mode!="rtl":return
    old=inspect(page);x=vertical(old[BRANCH]);src=screen(page,x,248);dst=screen(page,x-38,248)
    old_design=project()['design']
    page.mouse.click(*src);page.mouse.move(*src);page.mouse.down();page.mouse.move(*dst,steps=6)
    expect(page.locator('[data-route-preview]')).to_have_attribute('data-valid','true')
    page.mouse.up()
    page.wait_for_function("""([k,old])=>[...document.querySelectorAll('[data-route]')].find(e=>e.dataset.route===k)?.getAttribute('d')!==old""",arg=[BRANCH,old[BRANCH]])
    changed=routes(page)
    assert project()['design']==old_design
    assert len(points(changed[BRANCH]))==3 and abs(vertical(changed[BRANCH])-x+38)<1,(old[BRANCH],changed[BRANCH])
    assert points(changed[BRANCH])[0][0]!=154.325
    assert BRANCH in project()['wire_junctions']['top']
    page.reload();expect(page.locator('[data-wire-branch]')).to_have_count(2);assert routes(page)==changed
    print('PASS moved branch retains original trunk across reload',flush=True)
if __name__=='__main__':run(circuit,exercise)
