-- The farm selected Open-Meteo's free endpoint. Locations still require explicit activation.
alter table farm_ops.weather_sites alter column api_mode set default 'noncommercial';
