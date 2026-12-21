"""Real blank clicks, dangling geometry, then reconnect. No electrical edit until pickup."""
from free_routes_browser import fixture, run, expect

def exercise(page,mode,project):
    if mode!='rtl':return
    expect(page.locator('[data-route]')).to_have_count(31)
    old=project()['design']
    page.locator('#wire').click()
    pins=page.locator('[data-wire-pin-key]')
    # Dense test has an explicitly open input named NC; start from this receiver.
    pin=page.locator('[aria-label="引脚 NC"] [data-role="terminal-mark"]').first
    pin.click(force=True)
    expect(page.locator('[data-wire-preview]')).to_have_count(1)
    blanks=page.evaluate("""()=>{let box=document.getElementById('canvas').getBoundingClientRect(),r=[];for(const f of [[.24,.13],[.35,.17],[.53,.81]]){let hit=null;for(let i=0;i<1200&&!hit;i++){let x=Math.round(box.x+box.width*f[0]+(i%40)*2),y=Math.round(box.y+box.height*f[1]+((i/40|0)*2));if(document.elementFromPoint(x,y)?.hasAttribute('data-blank')) hit=[x,y];}r.push(hit)}return r}""")
    assert all(blanks),blanks
    for pos in blanks[:2]:page.mouse.click(*pos)
    page.mouse.dblclick(*blanks[2])
    expect(page.locator('[data-open-end]')).to_have_count(1)
    saved=project();assert old==saved['design']
    stub=next(iter(saved['open_wires']['top'].values()))
    assert len(stub['path'])>=4,stub
    page.reload(); expect(page.locator('[data-open-end]')).to_have_count(1)
    page.locator('#wire').click()
    page.locator('[data-open-end]').click(force=True)
    expect(page.locator('[data-wire-preview]')).to_have_count(1)
    src=page.locator('[data-wire-pin-key]').evaluate_all("""xs=>xs.find(x=>JSON.parse(x.dataset.wirePinKey)[0]==='p'&&JSON.parse(x.dataset.wirePinKey)[1]==='rst')?.dataset.wirePinKey""")
    if not src:src=page.locator('[data-wire-pin-key]').first.get_attribute('data-wire-pin-key')
    import json
    page.locator('[data-wire-pin-key='+json.dumps(src)+'] [data-role="terminal-mark"]').click(force=True)
    expect(page.locator('[data-open-end]')).to_have_count(0)
    assert project()['design']!=old
    page.keyboard.press('Control+z')
    expect(page.locator('[data-open-end]')).to_have_count(1)
    assert project()['design']==old
    page.locator('#wire').click()
    body=page.locator('[data-cell="trunk"] [data-role="module-outline"]').first
    body.click(force=True)
    expect(page.locator('#pointer')).to_have_attribute('aria-pressed','true')
    expect(page.locator('#selection')).to_contain_text('trunk')
    print('PASS: waypoints, double-click, reload, no phantom net, resume and undo',flush=True)

if __name__=='__main__':run(fixture,exercise)
