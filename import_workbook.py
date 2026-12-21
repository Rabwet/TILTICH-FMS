"""One-time import of the supplied 2026 ledger. No Excel formulas are executed."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import re
import sqlite3
from decimal import Decimal
from openpyxl import load_workbook


def weight(value):
    if value is None or isinstance(value, (int, float)):
        return value
    if not re.fullmatch(r'=\d+(?:\.\d+)?(?:\+\d+(?:\.\d+)?)+', value):
        raise ValueError(f"Unsupported tea formula {value!r}")
    return float(sum(map(Decimal, value[1:].split('+'))))


def extract(source):
    book = load_workbook(source, read_only=True)
    def rows(sheet, end):
        for row in book[sheet].iter_rows(min_row=5, max_row=end, values_only=True):
            if not row[0]:
                raise ValueError(f'Missing ID in {sheet}')
            yield [v.date().isoformat() if isinstance(v, dt.datetime) else v for v in row]

    def record(kind, fields, row, **extra):
        return dict(zip(fields.split(),row), kind=kind, imported=True, **extra)

    for row in rows('Animals_Herd',11):
        yield record('cow','id name tag breedCode breed owner location calvingYear calfSex calfStatus status notes',row, enterprise='Dairy')
    for row in rows('AI_Breeding_Records',12):
        due = (dt.date.fromisoformat(row[1])+dt.timedelta(days=280)).isoformat()
        yield record('event','id date time cow name owner location provider serial sire sireCode check',row, enterprise='Dairy',
                     event='Insemination', due=due, fee=row[13], notes=row[14])
    for row in rows('Daily_Milk_Records',126):
        yield record('weight','id date month day kg price',row, enterprise='Dairy', source=row[7],notes=row[8])
    for row in rows('Expenditures',51):
        enterprise = 'Dairy' if row[3] in ('Dairy Meal','Mineral / Lick','Calf Pellets','Hay') else 'Unassigned'
        yield record('expense','id date month category name quantity amount status notes',row,enterprise=enterprise)
    tea=book['Tea_Records']
    rates=[tea['C21'].value,tea['C22'].value]
    for row in rows('Tea_Records',16):
        yield record('teaMonth','id month',row,enterprise='Tea', ktda=weight(row[3]), green=weight(row[4]),rates=rates)
    for row in rows('Contacts_Vendors',12):
        if str(row[0]).startswith('CON-'):
            yield record('contact','id name role phone email location account source',row)
    book.close()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('workbook',type=Path)
    parser.add_argument('--db',type=Path,default=Path(os.environ.get('LOCALAPPDATA',Path.home()))/'Tiltich'/'farm.sqlite')
    args=parser.parse_args()
    data=list(extract(args.workbook))
    ids={r['id'] for r in data}
    assert len(data)==len(ids) and all(r.get('cow') in ids for r in data if r['kind']=='event')
    args.db.parent.mkdir(exist_ok=True,parents=True)
    db=sqlite3.connect(args.db)
    with db:
        db.execute('CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
        if db.execute('SELECT 1 FROM records LIMIT 1').fetchone():
            raise SystemExit('Import cancelled. The database already contains records.')
        db.executemany('INSERT INTO records VALUES (?,?)', [(r['id'],json.dumps(r,ensure_ascii=False,allow_nan=False)) for r in data])
    db.close()
    print(f'{len(data)} records imported into {args.db}')
    for month in sorted({r['month'] for r in data if r['kind']=='weight'}):
        group=[r for r in data if r.get('month')==month]
        print(month,round(sum(r.get('kg',0) for r in group),2),'kg milk,',sum(r.get('amount') or 0 for r in group),'KES recorded')


if __name__=='__main__':
    main()
