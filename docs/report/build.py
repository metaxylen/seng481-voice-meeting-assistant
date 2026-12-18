import markdown,re,pathlib
here=pathlib.Path(__file__).parent
md=(here/'REPORT.md').read_text()
body=markdown.markdown(md,extensions=['tables','md_in_html','toc'])
body=re.sub(r'<p><img alt="([^"]*)" src="([^"]*)" ?/></p>',lambda m:f'<figure class="fig"><img src="{m.group(2)}" alt=""><figcaption>{m.group(1)}</figcaption></figure>',body)
css='''
@page{size:A4;margin:20mm 20mm 20mm 20mm}
body{font-family:Georgia,"Times New Roman",serif;font-size:10.2pt;line-height:1.4;color:#111}
h1,h2,h3,table,figcaption,.title-page{font-family:Helvetica,Arial,sans-serif}
h2{font-size:15pt;margin:20pt 0 6pt;border-bottom:1px solid #999;padding-bottom:2pt;break-after:avoid}
h3{font-size:12pt;margin:14pt 0 4pt;break-after:avoid}
p{margin:0 0 7pt;text-align:justify}
ul,ol{margin:0 0 7pt;padding-left:18pt}li{margin-bottom:3pt}
table{border-collapse:collapse;width:100%;font-size:8.8pt;margin:6pt 0 10pt}tr{break-inside:avoid}.keep{break-inside:avoid}
th,td{border:1px solid #888;padding:3pt 5pt;vertical-align:top;text-align:left}
th{background:#e8e8e8}
code{font-family:Menlo,monospace;font-size:8.6pt;background:#f1f1f1;padding:0 2pt}
img{max-width:100%;display:block;margin:6pt auto;border:1px solid #ccc}
img[src$=".svg"]{border:none;max-height:none;width:100%}
figure.fig{margin:8pt 0;break-inside:avoid;text-align:center}figure.fig img{max-height:64mm;width:auto}
.keep{margin-top:4pt}ol{font-size:8.6pt}ol li{margin-bottom:1pt}.pb{break-after:page}
.title-page{text-align:center;padding-top:50mm}
.title-page .course{font-size:14pt;letter-spacing:.08em;text-transform:uppercase;color:#444}
.title-page .doc-title{font-size:30pt;margin:18pt 0 8pt}
.title-page .subtitle{font-size:12.5pt;color:#333;text-align:center}
.title-page .topic{font-size:10.5pt;color:#555;text-align:center;margin-top:20pt}
.title-page .team-title{font-size:13pt;font-weight:700;margin-top:30pt;text-align:center}
.team{list-style:none;padding:0;font-size:12pt}
.team li{margin:3pt 0}
.title-page .date{margin-top:30pt;font-size:12pt;text-align:center}.repo{font-size:10pt;color:#555;text-align:center}
.figrow{display:flex;gap:14pt;align-items:flex-start;justify-content:center;break-inside:avoid}
.figrow figure{margin:0;flex:1}.figrow figure.narrow{flex:0 0 22%}.figrow figure img{max-height:60mm;width:auto}
figure.fig img[src$='.svg']{width:100%;max-height:none}
figcaption{font-size:9pt;color:#333;text-align:center}
'''
html=f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Voice Translation Meeting Assistant - SENG 481 report</title><style>{css}</style></head><body>{body}</body></html>'
(here/'report.html').write_text(html)
