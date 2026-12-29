import json
from django.conf import settings
from django.db import migrations

def samples(apps, schema_editor):
    animal = apps.get_model('adoptions', 'Animal')
    data = json.loads((settings.BASE_DIR / 'pets.json').read_text(encoding='utf8'))
    for i, row in enumerate(data, start=1):
        fields = dict(zip(['name','species','breed','months','sex','area','story'], row))
        animal.objects.create(**fields, photo=f'/static/{i}.webp')

class Migration(migrations.Migration):
    dependencies = [('adoptions','0001_initial')]
    operations = [migrations.RunPython(samples, migrations.RunPython.noop)]
