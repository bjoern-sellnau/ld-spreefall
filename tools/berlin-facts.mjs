// Surveyed reference geometry for central Berlin, in WGS84.
//
// Every coordinate here is a real world position, transcribed by hand. This
// table is what the offline dataset builder turns into OSM XML when the
// Overpass API cannot be reached. Positions are good to roughly ten metres,
// which is below what a walker notices at street level, and building outlines
// are simplified to their principal rectangle unless the shape matters: the
// landmarks have theirs from the map (footprints.mjs). The river and the streets
// east of the Friedrichstrasse were set again from what the map has beside them,
// its bridges, squares and house fronts; they had been a hundred metres out and
// more, with the river where the Marx-Engels-Forum is.
//
// Sizes are metres: w is the east to west extent, d is the north to south
// extent, rot is a clockwise rotation in degrees about the centre.

import { FOOTPRINTS } from './footprints.mjs';
import { unproject } from './geo.mjs';

export const CENTRE_LAT = 52.5163;

// Street centrelines, west to east or north to south.
export const STREETS = [
  { name: 'Unter den Linden', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.38050, 52.51645], [13.38501, 52.51674], [13.39000, 52.51706], [13.39500, 52.51739], [13.39822, 52.51758]] },
  { name: 'Karl-Liebknecht-Strasse', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.39822, 52.51758], [13.39955, 52.51788], [13.40073, 52.51827], [13.40229, 52.51878], [13.40427, 52.51969],
          [13.40649, 52.52087], [13.40789, 52.52155], [13.40959, 52.52231], [13.41165, 52.52299]] },
  { name: 'Pariser Platz', cls: 'pedestrian_area', surface: 'sett',
    pts: [[13.3782, 52.51584], [13.3809, 52.51586], [13.3809, 52.51672], [13.3782, 52.51670]] },
  { name: 'Ebertstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3768, 52.52020], [13.3766, 52.51880], [13.3765, 52.51740], [13.3766, 52.51627], [13.3768, 52.51480], [13.3771, 52.51330], [13.3766, 52.51160], [13.3762, 52.51020]] },
  { name: 'Wilhelmstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3808, 52.52060], [13.3810, 52.51900], [13.3812, 52.51750], [13.3813, 52.51600], [13.3815, 52.51450], [13.3817, 52.51300], [13.3818, 52.51150], [13.3820, 52.51000], [13.3822, 52.50840]] },
  { name: 'Friedrichstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3866, 52.52480], [13.3868, 52.52300], [13.3871, 52.52010], [13.3876, 52.51720], [13.3879, 52.51660], [13.3885, 52.51400], [13.3892, 52.51130], [13.3898, 52.50900], [13.3905, 52.50750]] },
  { name: 'Charlottenstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.39003, 52.52010], [13.39053, 52.51716], [13.39084, 52.51535], [13.39116, 52.51350], [13.39158, 52.51110],
          [13.39195, 52.50893], [13.39211, 52.50800]] },
  { name: 'Markgrafenstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.39290, 52.51540], [13.39321, 52.51361], [13.39364, 52.51115], [13.39401, 52.50900]] },
  { name: 'Glinkastrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3833, 52.51800], [13.3836, 52.51600], [13.3839, 52.51400], [13.3843, 52.51180]] },
  { name: 'Mauerstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.3846, 52.51600], [13.3850, 52.51400], [13.3855, 52.51180], [13.3860, 52.50980]] },
  { name: 'Oberwallstrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3968, 52.51660], [13.3972, 52.51500], [13.3976, 52.51350]] },
  { name: 'Behrenstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.37701, 52.51506], [13.38300, 52.51512], [13.38899, 52.51523], [13.39394, 52.51537], [13.39586, 52.51544]] },
  { name: 'Franzoesische Strasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.38380, 52.51421], [13.39000, 52.51461], [13.39239, 52.51476], [13.39600, 52.51500], [13.39822, 52.51514]] },
  { name: 'Jaegerstrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.38451, 52.51357], [13.39099, 52.51398], [13.39348, 52.51415], [13.39651, 52.51434], [13.39837, 52.51446]] },
  { name: 'Taubenstrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.38480, 52.51263], [13.39128, 52.51304], [13.39320, 52.51317], [13.39680, 52.51340]] },
  { name: 'Mohrenstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.38260, 52.51173], [13.38899, 52.51214], [13.39257, 52.51237], [13.39550, 52.51256], [13.39837, 52.51274]] },
  { name: 'Kronenstrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3852, 52.51100], [13.3915, 52.51118], [13.3975, 52.51135]] },
  { name: 'Leipziger Strasse', cls: 'primary', surface: 'asphalt', lanes: 6,
    pts: [[13.3778, 52.50975], [13.3850, 52.51010], [13.3925, 52.51046], [13.4000, 52.51083], [13.4055, 52.51110]] },
  { name: 'Gertraudenstrasse', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.40073, 52.51051], [13.40280, 52.51151], [13.40516, 52.51273]] },
  { name: 'Vossstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.3782, 52.51105], [13.3840, 52.51125], [13.3880, 52.51140]] },
  { name: 'Niederkirchnerstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.3785, 52.50830], [13.3855, 52.50848], [13.3910, 52.50862]] },
  { name: 'Zimmerstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.3880, 52.50852], [13.3950, 52.50872], [13.4010, 52.50888]] },
  { name: 'Dorotheenstrasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.37820, 52.51802], [13.38501, 52.51852], [13.39150, 52.51900], [13.39674, 52.51933]] },
  { name: 'Mittelstrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.38260, 52.51761], [13.38859, 52.51800], [13.39042, 52.51812]] },
  { name: 'Georgenstrasse', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.38279, 52.51955], [13.38920, 52.51987], [13.39453, 52.52055]] },
  { name: 'Reichstagufer', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.3785, 52.52036], [13.3840, 52.52052], [13.3878, 52.52062]] },
  { name: 'Scheidemannstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3700, 52.51796], [13.3752, 52.51800], [13.3800, 52.51806]] },
  { name: 'Paul-Loebe-Allee', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3706, 52.51968], [13.3760, 52.51972], [13.3800, 52.51976]] },
  { name: 'Heinrich-von-Gagern-Strasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3702, 52.51790], [13.3700, 52.51900], [13.3698, 52.51980]] },
  { name: 'Yitzhak-Rabin-Strasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3690, 52.51748], [13.3740, 52.51758], [13.3762, 52.51763]] },
  { name: 'Willy-Brandt-Strasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3700, 52.52030], [13.3704, 52.51900], [13.3708, 52.51780], [13.3712, 52.51680]] },
  { name: 'Hannah-Arendt-Strasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3768, 52.51340], [13.3810, 52.51348], [13.3845, 52.51356]] },
  { name: 'Cora-Berliner-Strasse', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.3800, 52.51452], [13.3801, 52.51392], [13.3802, 52.51344]] },
  // The east west axis, dead straight from the Gate to the Siegessaeule, which
  // are the two ends it is surveyed between: 13.3762/52.51602 at Platz des 18.
  // Maerz and 13.350117/52.514542 at the column, the latter from Structurae.
  // It used to stop at 13.3650, which is the western edge of the middle
  // district, so the avenue ended at a district line and the Grosser Stern
  // was not reachable along it. The points between the ends sit on the line.
  { name: 'Strasse des 17. Juni', cls: 'primary', surface: 'asphalt', lanes: 6,
    pts: [[13.351519, 52.514542], [13.3560, 52.514794], [13.3610, 52.515077],
          [13.3660, 52.515360], [13.3710, 52.515643], [13.3762, 52.51602]] },
  // West of the junction it carries on towards Ernst-Reuter-Platz. Only the
  // first kilometre of that is laid here, which is as far as the districts
  // this repository builds go.
  { name: 'Strasse des 17. Juni', cls: 'primary', surface: 'asphalt', lanes: 6,
    pts: [[13.348715, 52.514542], [13.342441, 52.514542], [13.336093, 52.514542]] },
  // The Grosser Stern itself: a ring about 95 m out from the column, which is
  // the carriageway the five streets meet on. It is laid as two arcs rather
  // than one closed way, because the line simplifier takes the first and last
  // point of a way as fixed and a way whose first and last point are the same
  // simplifies to nothing at all.
  { name: 'Grosser Stern', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.351519, 52.514542], [13.351413, 52.514213], [13.351109, 52.513934],
          [13.350654, 52.513748], [13.350117, 52.513683], [13.349580, 52.513748],
          [13.349125, 52.513934], [13.348821, 52.514213], [13.348715, 52.514542]] },
  { name: 'Grosser Stern', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.348715, 52.514542], [13.348821, 52.514871], [13.349125, 52.515150],
          [13.349580, 52.515336], [13.350117, 52.515401], [13.350654, 52.515336],
          [13.351109, 52.515150], [13.351413, 52.514871], [13.351519, 52.514542]] },
  // The four other arms of the star, by name and by the quadrant each one
  // leaves in. Their courses past the first few hundred metres are not
  // surveyed here, so each is laid straight: the junction is the point.
  { name: 'Spreeweg', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.351109, 52.515150], [13.352831, 52.516205], [13.354605, 52.517292]] },
  { name: 'Altonaer Strasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.349125, 52.515150], [13.347403, 52.516205], [13.345629, 52.517292]] },
  { name: 'Hofjaegerallee', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.351109, 52.513934], [13.352831, 52.512879], [13.354605, 52.511792]] },
  { name: 'Fasanerieallee', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.349125, 52.513934], [13.347403, 52.512879], [13.345629, 52.511792]] },
  { name: 'Tiergartenstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3650, 52.51000], [13.3700, 52.51010], [13.3745, 52.51032]] },
  { name: 'Lennestrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3700, 52.51075], [13.3735, 52.51060], [13.3760, 52.51030]] },
  { name: 'Potsdamer Strasse', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.3762, 52.50960], [13.3745, 52.50860], [13.3730, 52.50780]] },
  { name: 'Stresemannstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3770, 52.50930], [13.3763, 52.50840], [13.3757, 52.50780]] },
  { name: 'Koethener Strasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3735, 52.50930], [13.3722, 52.50840]] },
  { name: 'Am Kupfergraben', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.39332, 52.52171], [13.39499, 52.52066], [13.39707, 52.51925], [13.39748, 52.51867]] },
  { name: 'Bodestrasse', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.39758, 52.51937], [13.39823, 52.51961], [13.40006, 52.52033], [13.40095, 52.52087]] },
  { name: 'Am Lustgarten', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.39825, 52.51890], [13.39977, 52.51947], [13.40002, 52.52028]] },
  { name: 'Spandauer Strasse', cls: 'secondary', surface: 'asphalt', lanes: 4,
    pts: [[13.40324, 52.52227], [13.40412, 52.52109], [13.40501, 52.52008], [13.40604, 52.51915], [13.40727, 52.51814],
          [13.40833, 52.51748], [13.40907, 52.51630]] },
  { name: 'Rathausstrasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.40439, 52.51716], [13.40575, 52.51779], [13.40700, 52.51840], [13.40829, 52.51912], [13.41018, 52.51992],
          [13.41210, 52.52082], [13.41313, 52.52136]] },
  { name: 'Grunerstrasse', cls: 'primary', surface: 'asphalt', lanes: 6,
    pts: [[13.40907, 52.51630], [13.41091, 52.51766], [13.41313, 52.51928], [13.41500, 52.52037]] },
  { name: 'Panoramastrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.4098, 52.52180], [13.4102, 52.52090], [13.4106, 52.52010]] },
  { name: 'Alexanderstrasse', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.4142, 52.52250], [13.4146, 52.52100], [13.4150, 52.51960]] },
  { name: 'Burgstrasse', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.40091, 52.52087], [13.40195, 52.51985], [13.40280, 52.51894]] },
  { name: 'Neue Promenade', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.4000, 52.52320], [13.4030, 52.52310], [13.4055, 52.52295]] },
  { name: 'Oranienburger Strasse', cls: 'secondary', surface: 'asphalt', lanes: 2,
    pts: [[13.3900, 52.52480], [13.3950, 52.52440], [13.3995, 52.52380], [13.4020, 52.52330]] },
  { name: 'Monbijoustrasse', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3930, 52.52400], [13.3970, 52.52360], [13.3995, 52.52320]] },
  { name: 'Schiffbauerdamm', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3800, 52.52210], [13.3860, 52.52200], [13.3910, 52.52215]] },
  { name: 'Am Zeughaus', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.39595, 52.51867], [13.39755, 52.51879]] },
  { name: 'Werderscher Markt', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.3985, 52.51520], [13.4015, 52.51530], [13.4035, 52.51520]] },
  { name: 'Franzoesische Strasse Ost', cls: 'residential', surface: 'asphalt', lanes: 1,
    pts: [[13.4008, 52.51470], [13.4040, 52.51470], [13.4062, 52.51450]] },
  { name: 'Breite Strasse', cls: 'residential', surface: 'asphalt', lanes: 2,
    pts: [[13.40346, 52.51630], [13.40420, 52.51512], [13.40516, 52.51273]] },
  { name: 'Muehlendamm', cls: 'primary', surface: 'asphalt', lanes: 4,
    pts: [[13.40516, 52.51273], [13.40663, 52.51359], [13.40796, 52.51458], [13.40907, 52.51630]] },
  { name: 'Poststrasse', cls: 'pedestrian', surface: 'sett',
    pts: [[13.40545, 52.51757], [13.40649, 52.51666], [13.40796, 52.51567]] },
  { name: 'Karl-Marx-Allee', cls: 'primary', surface: 'asphalt', lanes: 6,
    pts: [[13.4150, 52.51900], [13.4150, 52.51900]] },
  { name: 'An der Spandauer Bruecke', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.4028, 52.52270], [13.4046, 52.52258]] },
  { name: 'Anna-Louisa-Karsch-Strasse', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.40095, 52.52087], [13.40280, 52.52164]] },
  { name: 'Unterwasserstrasse', cls: 'residential', surface: 'sett', lanes: 1,
    pts: [[13.4004, 52.51600], [13.4010, 52.51480]] },
];

// Footpaths and promenades that are not roads.
export const PATHS = [
  { name: 'Linden Promenade', cls: 'footway', surface: 'sett',
    pts: [[13.38120, 52.51650], [13.38600, 52.51681], [13.39100, 52.51713], [13.39600, 52.51745], [13.39807, 52.51758]] },
  { name: 'Tiergarten Hauptweg', cls: 'footway', surface: 'gravel',
    pts: [[13.3660, 52.51380], [13.3700, 52.51330], [13.3730, 52.51260], [13.3745, 52.51170]] },
  { name: 'Tiergarten Nordweg', cls: 'footway', surface: 'gravel',
    pts: [[13.3660, 52.51700], [13.3700, 52.51720], [13.3740, 52.51730]] },
  { name: 'Spreepromenade', cls: 'footway', surface: 'asphalt',
    pts: [[13.3790, 52.52012], [13.3860, 52.52030], [13.3930, 52.52056]] },
  { name: 'Lustgartenweg', cls: 'footway', surface: 'sett',
    pts: [[13.39866, 52.51788], [13.39984, 52.51928]] },
  { name: 'Marx-Engels-Forum Weg', cls: 'footway', surface: 'gravel',
    pts: [[13.40368, 52.51802], [13.40501, 52.51892], [13.40649, 52.51892]] },
];

// Waterways. Centrelines plus a half width in metres.
export const WATERWAYS = [
  { name: 'Spree', half: 26,
    pts: [[13.36500, 52.51920], [13.36999, 52.52000], [13.37521, 52.52056], [13.38000, 52.52086], [13.38600, 52.52100],
          [13.39025, 52.52136], [13.39276, 52.52209], [13.39409, 52.52233], [13.39615, 52.52222], [13.39837, 52.52164],
          [13.40037, 52.52058], [13.40154, 52.51965], [13.40229, 52.51878], [13.40316, 52.51793], [13.40405, 52.51710],
          [13.40530, 52.51607], [13.40700, 52.51503], [13.40840, 52.51445], [13.41091, 52.51393], [13.41500, 52.51393]] },
  { name: 'Spreekanal', half: 16,
    pts: [[13.39276, 52.52209], [13.39364, 52.52190], [13.39541, 52.52073], [13.39744, 52.51935], [13.39804, 52.51843],
          [13.39825, 52.51757], [13.39840, 52.51648], [13.39950, 52.51520], [13.40240, 52.51442], [13.40581, 52.51452],
          [13.40700, 52.51503]] },
];

// Green space outlines.
export const PARKS = [
  // The park used to stop at 13.3650, the middle district's western edge, so
  // half of it was outside the city this builds. It runs on westwards past
  // the Grosser Stern. The eastern half is as surveyed; the western outline
  // is laid to the shape of the park rather than to its boundary stones.
  { name: 'Grosser Tiergarten', kind: 'park',
    ring: [[13.3650, 52.51900], [13.3720, 52.51820], [13.3757, 52.51740], [13.3760, 52.51620],
           [13.3745, 52.51520], [13.3752, 52.51380], [13.3752, 52.51060], [13.3700, 52.51030],
           [13.3650, 52.51020], [13.3540, 52.51130], [13.3420, 52.51250], [13.3360, 52.51440],
           [13.3370, 52.51640], [13.3430, 52.51760], [13.3540, 52.51860]] },
  { name: 'Lustgarten', kind: 'park',
    ring: [[13.39843, 52.51782], [13.40063, 52.51855], [13.39989, 52.51936], [13.39773, 52.51860]] },
  { name: 'Marx-Engels-Forum', kind: 'park',
    ring: [[13.40297, 52.51870], [13.40483, 52.51981], [13.40631, 52.51867], [13.40445, 52.51748]] },
  { name: 'Monbijoupark', kind: 'park',
    ring: [[13.3948, 52.52290], [13.3996, 52.52300], [13.3992, 52.52400], [13.3944, 52.52390]] },
  { name: 'Fernsehturm Gruen', kind: 'grass',
    ring: [[13.40553, 52.51996], [13.40796, 52.52126], [13.41055, 52.52014], [13.40789, 52.51879]] },
  // The lawn in front of the Reichstag's west portico, bounded by
  // Scheidemannstrasse, Paul-Loebe-Allee and Heinrich-von-Gagern-Strasse.
  { name: 'Platz der Republik', kind: 'grass',
    ring: [[13.3706, 52.51806], [13.3752, 52.51808], [13.3752, 52.51962], [13.3706, 52.51960]] },
  { name: 'Kanzleramtspark', kind: 'grass',
    ring: [[13.3672, 52.51930], [13.3712, 52.51940], [13.3710, 52.51996], [13.3670, 52.51986]] },
];

// Landmark and other named buildings. w is east to west, d is north to south.
// `clear` is the open ground kept around the building, in metres, so the block
// generator cannot wall in the things people came to look at. Without it the
// Reichstag ends up behind a row of flats.
export const BUILDINGS = [
  // Those without a place and a size have both from their outline on the map, in
  // footprints.mjs, and their height is to the top of whatever stands on them.
  // The gate and the two houses at its shoulders are buildings of their own there,
  // as they are here: the 62.5 or 65.5 m that most lists give for the gate are the
  // three together, and the gate alone is 33.5 from cornice to cornice and 11 deep.
  { key: 'brandenburg_gate', name: 'Brandenburger Tor',
    h: 26, kind: 'gate', material: 'sandstone', colour: '#d8c9a8', clear: 46 },
  { key: 'torhaus_nord', name: 'Noerdliches Torhaus',
    h: 10, kind: 'gatehouse', material: 'sandstone', colour: '#d8c9a8', clear: 14 },
  { key: 'torhaus_sued', name: 'Suedliches Torhaus',
    h: 10, kind: 'gatehouse', material: 'sandstone', colour: '#d8c9a8', clear: 14 },
  { key: 'reichstag', name: 'Reichstagsgebaeude',
    h: 47, kind: 'reichstag', material: 'sandstone', colour: '#cfc3a6', clear: 58 },
  { key: 'berliner_dom', name: 'Berliner Dom',
    h: 98, kind: 'cathedral', material: 'sandstone', colour: '#c9bda2', clear: 42 },
  { key: 'tv_tower', name: 'Berliner Fernsehturm',
    h: 368, kind: 'tv_tower', material: 'concrete', colour: '#d5d5d2', clear: 62 },
  { key: 'humboldt_forum', name: 'Humboldt Forum',
    h: 72, kind: 'palace', material: 'sandstone', colour: '#d3c7ab', clear: 26 },
  { key: 'konzerthaus', name: 'Konzerthaus Berlin',
    h: 37, kind: 'temple', material: 'sandstone', colour: '#d0c4a8', clear: 32 },
  { key: 'franz_dom', name: 'Franzoesischer Dom',
    h: 60.6, kind: 'tower_dome', material: 'sandstone', colour: '#cdbfa0', clear: 30 },
  { key: 'deutscher_dom', name: 'Deutscher Dom',
    h: 60.6, kind: 'tower_dome', material: 'sandstone', colour: '#cdbfa0', clear: 30 },
  { key: 'zeughaus', name: 'Zeughaus',
    h: 22, kind: 'courtyard', material: 'sandstone', colour: '#d6b98e', clear: 20 },
  { key: 'neue_wache', name: 'Neue Wache',
    h: 13.5, kind: 'temple', material: 'sandstone', colour: '#d0c4a8', clear: 20 },
  { key: 'staatsoper', name: 'Staatsoper Unter den Linden',
    h: 30, kind: 'temple', material: 'sandstone', colour: '#e0d3b4', clear: 20 },
  { key: 'hedwig', name: 'St.-Hedwigs-Kathedrale',
    h: 37.5, kind: 'rotunda', material: 'sandstone', colour: '#cfc2a4', clear: 24 },
  { key: 'hu', name: 'Humboldt-Universitaet',
    h: 24, kind: 'courtyard', material: 'plaster', colour: '#e4d9bd', clear: 20 },
  { key: 'alte_bibliothek', name: 'Alte Bibliothek',
    h: 24, kind: 'block', material: 'plaster', colour: '#ddd0b2' },
  { key: 'adlon', name: 'Hotel Adlon', lat: 52.51592, lon: 13.38024,
    w: 88, d: 58, h: 26, kind: 'block', material: 'plaster', colour: '#e6dcc4', clear: 14 },
  { key: 'dz_bank', name: 'DZ Bank', lat: 52.51572, lon: 13.37876,
    w: 58, d: 42, h: 23, kind: 'block', material: 'stone', colour: '#dcd6c8', clear: 14 },
  // Pariser Platz 4, and it is on the SOUTH side, not the north. It stood on
  // the north here for a long time, across the square from the DZ Bank, and
  // three sources say otherwise: the square's own list runs anticlockwise
  // from the Gate as Haus Sommer, US embassy, DZ Bank, Akademie, Adlon, so
  // all four are the south side; Baedeker 1928 puts the Akademie at Nr. 4 on
  // the Suedseite with the French embassy at Nr. 5 opposite; and Baunetz
  // describes the new facade as being in the southeast corner of the square
  // with the archive closing the plot off towards Behrenstrasse, which runs
  // behind the south side. The DZ Bank's own neighbour note settles where
  // along that side: its east facade adjoins the Akademie. So this sits with
  // its west wall on the bank's east wall and its front on the same line.
  { key: 'akademie', name: 'Akademie der Kuenste', lat: 52.51575, lon: 13.37948,
    w: 40, d: 36, h: 22, kind: 'block', material: 'glass', colour: '#b8c6cc', clear: 14 },
  // Pariser Platz 2. Wikipedia gives 52 30 55 N, 13 22 42 E and Structurae
  // 52 30 55.12 N, 13 22 42.07 E, which is where this now stands; it was 34 m
  // north and 51 m west of that, on the wrong side of the square's corner.
  { key: 'us_embassy', name: 'Botschaft der Vereinigten Staaten', lat: 52.515311, lon: 13.378353,
    w: 60, d: 46, h: 22, kind: 'block', material: 'stone', colour: '#ded7c2', clear: 14 },
  // The Siegessaeule on the Grosser Stern. 66.89 m to the top of the Victoria
  // by Structurae, 66.9 by the Bundestag's own note and 67 rounded by the
  // city; the viewing platform is at 50.66 and the figure is 8.32 of the
  // total. The outline is the lowest of the round steps, 59 m across.
  { key: 'siegessaeule', name: 'Siegessaeule',
    h: 66.9, kind: 'victory_column', material: 'sandstone',
    colour: '#cdbfa0', clear: 58 },
  { key: 'altes_museum', name: 'Altes Museum',
    h: 29.5, kind: 'temple', material: 'sandstone', colour: '#cfc2a2', clear: 24 },
  { key: 'neues_museum', name: 'Neues Museum',
    h: 28, kind: 'block', material: 'brick', colour: '#b08466', clear: 20 },
  { key: 'pergamon', name: 'Pergamonmuseum', lat: 52.52112, lon: 13.39675,
    w: 104, d: 88, rot: 51, h: 27, kind: 'courtyard', material: 'stone', colour: '#c7bda6', clear: 22 },
  { key: 'nationalgalerie', name: 'Alte Nationalgalerie',
    h: 29.4, kind: 'temple', material: 'sandstone', colour: '#cbbe9e', clear: 22 },
  { key: 'bode', name: 'Bode-Museum',
    h: 38.8, kind: 'dome_block', material: 'sandstone', colour: '#cdc0a2', clear: 26 },
  { key: 'rotes_rathaus', name: 'Rotes Rathaus',
    h: 94, kind: 'town_hall', material: 'brick', colour: '#9d4b32', clear: 26 },
  { key: 'marienkirche', name: 'Marienkirche',
    h: 90, kind: 'church', material: 'brick', colour: '#a8674a', clear: 28 },
  { key: 'nikolaikirche', name: 'Nikolaikirche',
    h: 84.4, kind: 'church', material: 'brick', colour: '#a06a4c', clear: 24 },
  // These five, and only these, have a shape of their own offline and no outline
  // in footprints.mjs: the map has them in a dozen pieces each, every one with
  // its own height, and that is far better than the one block drawn for them here.
  { key: 'sony_center', name: 'Sony Center', lat: 52.50950, lon: 13.37320,
    w: 112, d: 104, h: 68, kind: 'glass_block', material: 'glass', colour: '#9fb4c0', clear: 22 },
  { key: 'kollhoff', name: 'Kollhoff-Tower', lat: 52.50930, lon: 13.37600,
    w: 40, d: 40, h: 103, kind: 'tower', material: 'brick', colour: '#9b5f42', clear: 20,
    pieces: { 'building:material': 'brick', 'building:colour': '#9b5f42' } },
  { key: 'bahntower', name: 'BahnTower',
    h: 103, kind: 'glass_tower', material: 'glass', colour: '#8fa8b8', clear: 20 },
  { key: 'beisheim', name: 'Beisheim Center', lat: 52.51002, lon: 13.37610,
    w: 52, d: 42, h: 71, kind: 'tower', material: 'stone', colour: '#cfc6b4', clear: 18 },
  { key: 'mall_of_berlin', name: 'Mall of Berlin', lat: 52.50950, lon: 13.37960,
    w: 150, d: 118, h: 30, kind: 'block', material: 'stone', colour: '#cdc7ba', clear: 16 },
  { key: 'bundeskanzleramt', name: 'Bundeskanzleramt', lat: 52.52050, lon: 13.36940,
    w: 120, d: 100, h: 36, kind: 'block', material: 'concrete', colour: '#dcd8ce', clear: 30 },
  { key: 'paul_loebe', name: 'Paul-Loebe-Haus', lat: 52.52020, lon: 13.37440,
    w: 200, d: 50, h: 23, kind: 'block', material: 'concrete', colour: '#d8d4ca', clear: 24 },
  { key: 'luders_haus', name: 'Marie-Elisabeth-Lueders-Haus', lat: 52.51960, lon: 13.37940,
    w: 100, d: 58, h: 23, kind: 'block', material: 'concrete', colour: '#d6d2c8', clear: 24 },
  { key: 'jakob_kaiser', name: 'Jakob-Kaiser-Haus', lat: 52.52020, lon: 13.37760,
    w: 90, d: 62, h: 26, kind: 'block', material: 'stone', colour: '#d4cec0', clear: 22 },
  { key: 'komische_oper', name: 'Komische Oper', lat: 52.51700, lon: 13.38590,
    w: 60, d: 44, h: 24, kind: 'block', material: 'plaster', colour: '#dbd0b4' },
  { key: 'admiralspalast', name: 'Admiralspalast', lat: 52.52080, lon: 13.38790,
    w: 50, d: 36, h: 24, kind: 'block', material: 'plaster', colour: '#ddd2b8' },
  { key: 'auswaertiges_amt', name: 'Auswaertiges Amt', lat: 52.51430, lon: 13.40010,
    w: 120, d: 84, h: 30, kind: 'courtyard', material: 'stone', colour: '#c9c3b2', clear: 18 },
  { key: 'stadtbibliothek', name: 'Berliner Stadtbibliothek', lat: 52.51590, lon: 13.40160,
    w: 70, d: 52, h: 26, kind: 'block', material: 'stone', colour: '#cbc5b6' },
  { key: 'park_inn', name: 'Park Inn Alexanderplatz', lat: 52.52260, lon: 13.41320,
    w: 84, d: 30, h: 125, kind: 'slab_tower', material: 'concrete', colour: '#cfd2d4', clear: 22 },
  { key: 'galeria', name: 'Galeria Alexanderplatz',
    h: 30, kind: 'block', material: 'stone', colour: '#c4c4c0', clear: 18 },
  { key: 'berolinahaus', name: 'Berolinahaus', lat: 52.52140, lon: 13.41080,
    w: 60, d: 44, h: 30, kind: 'block', material: 'stone', colour: '#cbc8bc' },
  { key: 'alexanderhaus', name: 'Alexanderhaus', lat: 52.52072, lon: 13.41100,
    w: 62, d: 40, h: 28, kind: 'block', material: 'stone', colour: '#cbc8bc' },
  { key: 'berliner_ensemble', name: 'Berliner Ensemble', lat: 52.52290, lon: 13.38610,
    w: 46, d: 40, h: 26, kind: 'block', material: 'plaster', colour: '#dccfae' },
  { key: 'friedrichstadtpassagen', name: 'Friedrichstadt-Passagen', lat: 52.51470, lon: 13.38840,
    w: 92, d: 78, h: 30, kind: 'block', material: 'stone', colour: '#cfcabc' },
  { key: 'hotel_de_rome', name: 'Hotel de Rome',
    h: 26, kind: 'block', material: 'plaster', colour: '#ddd1b2' },
  { key: 'bundesrat', name: 'Bundesrat', lat: 52.50852, lon: 13.38160,
    w: 88, d: 54, h: 26, kind: 'block', material: 'plaster', colour: '#dcd2b6', clear: 16 },
  { key: 'detlev_rohwedder', name: 'Bundesfinanzministerium', lat: 52.50880, lon: 13.38430,
    w: 150, d: 90, h: 24, kind: 'courtyard', material: 'plaster', colour: '#d8cdb0', clear: 16 },
  { key: 'hauptbahnhof', name: 'Berlin Hauptbahnhof', lat: 52.52480, lon: 13.36940,
    w: 160, d: 90, h: 32, kind: 'glass_block', material: 'glass', colour: '#a8bcc6', clear: 28 },
].map((b) => {
  const f = FOOTPRINTS[b.key];
  if (!f) return b;
  const [lon, lat] = unproject(f.at[0], f.at[1]);
  return { ...b, lat, lon, ring: f.ring, holes: f.holes, called: f.name };
});

// The stelae field of the Memorial to the Murdered Jews of Europe.
export const MEMORIAL = {
  name: 'Denkmal fuer die ermordeten Juden Europas',
  ring: [[13.37700, 52.51352], [13.37985, 52.51352], [13.37985, 52.51438], [13.37700, 52.51438]],
  count: 2711,
  stelaW: 0.95,   // east to west
  stelaD: 2.38,   // north to south
  gap: 0.95,
};

// Landmark cards shown in game.
export const LANDMARK_CARDS = [
  { key: 'siegessaeule', name: 'Siegessaeule', lat: 52.514542, lon: 13.350117, radius: 90,
    text: 'Raised in 1873 for three won wars and moved here from the Koenigsplatz by the Nazis in 1939, which is also when it gained a drum and grew to 66.9 m. Berlin calls the Victoria on top Goldelse.' },
  { key: 'grosser_tiergarten', name: 'Grosser Tiergarten', lat: 52.51440, lon: 13.35800, radius: 120,
    text: 'The Elector\'s hunting ground, laid out as a park by Lenne in the 1830s. It was cut down for firewood in the winters after 1945 and planted again, tree by tree, from 1949.' },
  { key: 'us_embassy', name: 'Botschaft der Vereinigten Staaten', lat: 52.515311, lon: 13.378353, radius: 55,
    text: 'Pariser Platz 2, on the plot the embassy held from 1939. It stood empty inside the death strip for twenty eight years and the new house opened on 4 July 2008.' },
  { key: 'brandenburg_gate', name: 'Brandenburg Gate', lat: 52.51627, lon: 13.37770, radius: 55,
    text: 'Carl Gotthard Langhans finished this sandstone gate in 1791 as a city toll gate, and for twenty eight years after 1961 it stood walled off inside the death strip.' },
  { key: 'reichstag', name: 'Reichstag', lat: 52.51861, lon: 13.37617, radius: 70,
    text: 'Burned in 1933, shelled to a shell in 1945 and given a walkable glass dome by Norman Foster in 1999, so that the public literally stands above the parliament.' },
  { key: 'memorial', name: 'Holocaust Memorial', lat: 52.51395, lon: 13.37843, radius: 70,
    text: 'Peter Eisenman set 2711 concrete stelae on undulating ground in 2005. There is no prescribed path and no inscription, only the field.' },
  { key: 'unter_den_linden', name: 'Unter den Linden', lat: 52.51706, lon: 13.39000, radius: 45,
    text: 'The lime tree avenue laid out in 1647 so the Elector could ride from his palace to the Tiergarten hunting ground without leaving the shade.' },
  { key: 'bebelplatz', name: 'Bebelplatz', lat: 52.51657, lon: 13.39382, radius: 45,
    text: 'On 10 May 1933 students burned some twenty thousand books here. Micha Ullman sunk an empty white library under the square as the memorial.' },
  { key: 'gendarmenmarkt', name: 'Gendarmenmarkt', lat: 52.51356, lon: 13.39281, radius: 55,
    text: 'Two matching cathedrals, French and German, flank Schinkel concert hall on what is widely called the most beautiful square in Berlin.' },
  { key: 'berliner_dom', name: 'Berlin Cathedral', lat: 52.51907, lon: 13.40096, radius: 70,
    text: 'The Hohenzollern court church of 1905, its copper dome burnt out in 1944 and not fully restored until 1993.' },
  { key: 'museum_island', name: 'Museum Island', lat: 52.52020, lon: 13.39800, radius: 70,
    text: 'Five museums built between 1830 and 1930 on a sandbank in the Spree, a UNESCO World Heritage Site since 1999.' },
  { key: 'tv_tower', name: 'Fernsehturm', lat: 52.52082, lon: 13.40942, radius: 80,
    text: 'At 368 metres the tallest structure in Germany, opened in 1969. Berliners named the cross that sunlight throws on its sphere the Pope revenge.' },
  { key: 'potsdamer_platz', name: 'Potsdamer Platz', lat: 52.50960, lon: 13.37630, radius: 70,
    text: 'Europe busiest intersection in the 1920s, a minefield after 1961, and a brand new quarter of towers after 1993.' },
  { key: 'spree', name: 'The Spree', lat: 52.52086, lon: 13.38000, radius: 55,
    text: 'The river the city was founded on, running 400 kilometres from Lusatia to the Havel and moving so slowly it sometimes flows backwards.' },
];

export const STATIONS = [
  { name: 'Brandenburger Tor', lat: 52.51630, lon: 13.38070, kind: 'subway' },
  { name: 'Unter den Linden', lat: 52.51680, lon: 13.38790, kind: 'subway' },
  { name: 'Friedrichstrasse', lat: 52.52005, lon: 13.38712, kind: 'station' },
  { name: 'Museumsinsel', lat: 52.51720, lon: 13.39830, kind: 'subway' },
  { name: 'Hausvogteiplatz', lat: 52.51280, lon: 13.39610, kind: 'subway' },
  { name: 'Stadtmitte', lat: 52.51120, lon: 13.38870, kind: 'subway' },
  { name: 'Mohrenstrasse', lat: 52.51140, lon: 13.39030, kind: 'subway' },
  { name: 'Potsdamer Platz', lat: 52.50960, lon: 13.37630, kind: 'station' },
  { name: 'Spittelmarkt', lat: 52.51160, lon: 13.40100, kind: 'subway' },
  { name: 'Rotes Rathaus', lat: 52.51780, lon: 13.40650, kind: 'subway' },
  { name: 'Hackescher Markt', lat: 52.52270, lon: 13.40230, kind: 'station' },
  { name: 'Alexanderplatz', lat: 52.52150, lon: 13.41100, kind: 'station' },
];

export const RAILWAYS = [
  { name: 'Stadtbahn', kind: 'rail',
    pts: [[13.36500, 52.52560], [13.37200, 52.52400], [13.38000, 52.52130], [13.38710, 52.52019], [13.39246, 52.52060],
          [13.39575, 52.52144], [13.39866, 52.52227], [13.40220, 52.52254], [13.40649, 52.52254], [13.40988, 52.52209],
          [13.41180, 52.52141], [13.41387, 52.51992]] },
  { name: 'Tram M5', kind: 'tram',
    pts: [[13.41500, 52.52263], [13.41165, 52.52292], [13.40959, 52.52224], [13.40789, 52.52147], [13.40649, 52.52079],
          [13.40495, 52.52001], [13.40406, 52.52102], [13.40318, 52.52220]] },
];
