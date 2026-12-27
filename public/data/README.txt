Railway data for the Bangladesh map
===================================

services.bin     stations, trains and booked times
alignments.bin   the railway line between each pair of stops
regions.bin      the eight divisions, used only for searches
boundaries.bin   coast and borders
neighbours.bin   labels and outlines around Bangladesh
snapshot.json    the date and size of this release

Each .bin file is gzip-compressed JSON.

Licence and credit
------------------
Railway lines, station positions, and the coast and borders of Bangladesh:
(c) OpenStreetMap contributors. These files are available under the Open
Database License (ODbL) v1.0.
https://www.openstreetmap.org/copyright
https://opendatacommons.org/licenses/odbl/1-0/

Surrounding land and borders: Natural Earth, public domain.
https://www.naturalearthdata.com/

Timetable: typed from Bangladesh Railway timetable 54, in effect from
10 March 2025, plus a few later changes from public notices and news reports.
https://railway.gov.bd/
This is not an official Bangladesh Railway file. Errors are possible.

Reading services.bin
--------------------
stations: longitude, latitude, English name, zone, railway division (both empty
now), administrative division, Bangla name, type (J junction, T terminal,
H halt) and grade. Station codes belong to this project.

trains: number, name, category (IC intercity, ML mail and express, CM commuter,
LC local), running days (Sunday is bit zero), stops and time offsets. Stop
times are minutes from midnight, Bangladesh time, on the day the train starts.

Reading alignments.bin
----------------------
A route key joins two station codes in alphabetical order with a hyphen. Its
numbers choose lines, counting from one. A negative number means the line is
reversed. Flags mark bridges (1) and tunnels (2).

A line shows the likely route. It does not show which platform or track a
train uses.

Not in this release
-------------------
Live positions, delays, and mail, commuter and local trains. Seven stations
have approximate positions. See data/bd/stations.csv in the source code.
