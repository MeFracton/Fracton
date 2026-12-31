/**
 * Names that labs use for more than one pill: a "Louis Vuitton" can be a hexagon, a bar or the letters cut out.
 * Sorted by eye from the labs' photos. The designs of a name are in the order of their numbers ("Louis Vuitton 2"
 * is the second one), each with what it looks like and the share codes of its samples. Colours stay together.
 * The numbers are in links people share, so never change or reuse one: a new design goes at the end.
 * New samples are sorted by scripts/pill-sorting.mjs, which compares their photo with the ones in here.
 */
export const PILL_DESIGN_CODES = {
	'2cb': [
		['Cut-out letters', '10la4zy3vwv 10m3mqqg3ba 10si6pabgn2 11crp9iowll 12bitswxyod 14r6ceault9 14rkcd7f6nv 161av8tffdb 18328eys0d5 1airnzak4vp 1ais66ebrsj 1cwloywddnc 1dblnj6epyz 1expydikwlu 1kvimj4w4iu 1l8om1i9lgm 1mpexttwrxo 1q1gkkehfb6 1q50yqetprc 1q9f669tmwz 1qo7b90r68z 1ra8if1lijw 1trsdm2wj5p 1v5i9logojt 1vfgu0qi0e3 1w4bdf5xsbs 1xbi3o1t6pv 239mhiz5mo8 25qw3g7i3bo 268xvuc8566 26k6lsitb3d 28vtlmnsg3g 28wgmd7zq9m 2d1tvgpbfck 2ey9no7z9gk 2f6ap7qfsx 2gbbhz19p7d 5of5ka11dw 5y5uzmewjy 7fj04s8mak 7zfoqlh39s 856kvcsj9l csoupf2npo durezn3n34 eh4kbvjgw6 enrvhsme6d f6jj2xo090 fyyobg0uga hohzz2vu95 jzxcb0bn9w lv7k7zyugm m98big53h8 vejwkhslst vu7c4lpv7m w7pf73q1l9 y2h6uajy2e yaq2wx9ee yj1tgnhe3t zz0i53smmy'],
		['Square', '1jogxttknb 1ruws6q0w0o aa3tk936t0 fw5exzdcrs tmv0zq89ml yvzy5ffg4r'],
		['Round', '188hmxnz48n'],
		['Cut-out small letters', '15vyth93cwk'],
	],
	'7up': [
		['Round', '2ca8nxj6zp0'],
		['Cup', '1kkgdb3b77v'],
	],
	'acab': [
		['Pig', '1d93bvvhch6 k8yk5hiuws p0qf9euub2'],
		['Cloud', '1c41h9gtf6x 2flx3dzeahl nrjyrk55f0'],
	],
	'ace-of-spades': [
		['Spade shape', '10xitf0bxn7 1bhiuj3nwuw 1ljq3w6fwrq 20czg96wdre 25lv5opbz8k 264epyjdnsp 28i57pqbhgc 5z5eui2mwi 8g273ib354 eliufgmlo4 w848voofne wid9uri99y'],
		['Playing card', '48alare0ox wrsq3s5pfy'],
		['Round', '1o3mqgggl5q'],
	],
	'android': [
		['Robot', '1zfk7h9qn8t 21hc45pbhzl vj03pj1ex7'],
		['Round', '1jk368i6nje 24rprefh1v4'],
	],
	'angry-birds': [
		['Round bird', '11jbwnzh6p8 120hr3dkils 17499cfgcf9 199d9sbl0yg 1arxbeti9fw 1ayn7kw1ilp 1n7alg7qnt 1ow8rr35hhq 1rrj8vc3ncd 1uxf517baqp 23p1ajxpmqf 2dpdvkei69q 3qc0bn26j7 6p0j0gu8rd ecztitjnw svgxoz18rh ydez0m12k'],
		['Pointed bird', 'dw2toak4wk'],
	],
	'apple': [
		['Round with an apple', '1d02b9mmpyr 28nmqo385dj btvr8xlejj i4iz3c6egc mdj9h6eu9z'],
		['Two rounds', '1rm46bli2ci'],
		['Cup', '1vhoiuhwem3'],
		['Rectangle', '6mgxr3n9db'],
	],
	'armani': [
		['Shield with EA7', '11f0gklu58r 14ylshmcqzz 19e1jym3ian 1kmssb0ymfb 1lhfo7611gx 1udsrpafpp0 27kywvi8jll jj97jkk27k z646v5vyo5'],
		['Eagle', 'qllc33u2wp'],
		['Rectangle', '1g4rdq7utps'],
	],
	'audi': [
		['Four rings', '10ei21kvaly 10pwru8ozrc 125q3lg07bi 12bihgzg4x8 142x87aeypm 149z5htbw1c 14njgapma89 14zmowqnf6o 150xrshryg6 151nv89fwvp 15fzegys5g5 15ghwsvzxeh 15sj1tbapiu 16axz84scd1 16dpkhrc2em 16tad8y41zq 170swrgv5xj 171m2e2vpck 1738z28vj5d 17iz65tr7sr 17yutw4nab7 182apot7s58 18dwa7hewjj 19ksmtwq6c5 19td22pb1p8 1aodzaf9eb1 1aohs8byoea 1asrn1dlbln 1atw9ma1j5k 1b9fjiwzh35 1b9n7nvbv4t 1bewhdi1ye0 1bj6kve6q9 1bzvj1qrl8c 1c0o1sij2ft 1cdqp09ebmq 1ceg91k6m8n 1cesv5lp1cz 1cfwinhb77w 1dcykokyati 1dlp3lh8koc 1f6yltwz8m6 1fxk2flrziz 1g2xv3hp4bu 1g46garkpos 1g9u5b366jg 1gcqnp1tuc2 1gl0pny0x1u 1gpbr6v5utc 1gu5pbaexa5 1hcac4i6ij1 1hwvk5azvas 1i1qzj3zqz 1idqoasd7cq 1im9w70ixej 1isovcptmch 1jqlz18tws7 1k017b29vb4 1k5wzegudeg 1kdj6ohzawv 1kimy6nux49 1md6g8q360 1nan93pzwzd 1newh0d4dk9 1nmxx8j0qax 1nzv1py1o84 1oem9ft7n1b 1oleupl5enx 1p1mzw3qzqo 1p8ufi80gjt 1pbylzd376w 1qk7daoq1kq 1quz8k1yzjz 1r9wxiya66y 1rcry9twzyd 1rdn89ehmvh 1sc17ep1xr4 1slxnc28uv2 1sz6x84sqsx 1tgrxqy8m9o 1tzne8kwbvv 1u06egbcb80 1u1ivjhpp4 1u9bvrwyk7o 1ugptmqlbpv 1uhg9cacaxc 1uv04qln931 1v4g2wrwp1z 1vc1ybqowc9 1vdjyqsnryk 1vjofmxdb7b 1vnl13lyi6p 1vwxt9orad4 1w4bxn11aws 1w61tu5g6gh 1w6nev9936n 1wlokemwjkx 1wm2vyw762c 1x5qj7fzsku 1xaoh7o6lt6 1xoxbbrqwzc 1xsfcp8xvm8 1yh32dlvyj4 1yhgk3i8j50 1yvkgyqligo 1ywx0el3gw4 1yxy4nu1au9 1yxyre3ziio 1z36bdeaz6u 1z38skd7vrv 20aiyva2vvk 20n9htrylem 2161a0m5t05 217gkzwm56n 21mk7w5sju2 21yqk6otph7 22oase2vmmn 22witxw7rku 23hvtxahpfk 23zpso7q6nx 24p3vren2j2 25jn8gyc2ww 25mrmajco0y 25shqgou7kh 25trhn3nfo9 26tv2wisg2l 26zsr1626lp 27ses6l2dfc 285vx2vxsxc 28kndn45z8a 28psjzowkpm 28rir62hcfk 28ujagewpub 298al4tqy3c 29v5282em6l 29z3n8w0f8u 2a1z743tpne 2aih37x82dp 2bb4rteb781 2bhesoajbo0 2bu5ywik2y5 2c6k498s3j0 2cbz2vbbyj3 2cf37noj0gx 2ck92v1smvy 2cs2fh8juju 2cu7by7fw55 2dsc7yez0g8 2dyghmp1ljr 2e47uv8x8ly 2ecog4qi5i9 2ehk6ojxgkz 2eo1cw2jl87 2fewogjd9r4 2ffhze16cak 2fql1z3n7xe 2fsgif220x1 2fzsqdpnhl7 2g5ljaq8sdd 2g79ghr9r99 2kr6qxfly5 2tw78oaczs 2xzt1n3lmk 3nnecofe3d 46hhg4atwh 4gixa31k3l 4j2mvljytd 4vmtuuozvu 4zdq9utqh7 5q89cj5jbx 61bdfp7pj8 62hlrkp704 6erukqbx60 6h8165q7x9 6smln4hm0l 84h09b7m88 88gm30to90 89klturuxv 8gc7rh1x3v 9fy1qgwxv3 aam1lw0bov acs9hvn9ku bpajivkruk bvqrfx5qlk c9alhnxlxe cgmq9t2y02 curualuftw d879dcrjlk de99nnplp8 dwdun74s12 ebaqfugztc esc7z0g2y4 eu8rtfavt5 f6xtlmrttt f8jjbaan5u fk2qwv6y7u frmc0dvps0 g024j4acrf g42c4s5gt9 gg7zur5pb1 ghyvnqcal8 gwd9fqqhsz h8zhlyn5kj hnm14iiy2k iysmr2d02 j06bemnwjz jk3rpz4qzw jvsyyj6u72 jzh53b1iq8 k1sr7mohuo k4b2hon28k kmbvzcdrwg l5hcfr39ji lmwnrc1dyk lsk10zso76 lwurxugq1u lxxvn5umyz mecs6xlkup mg4u5nuyfo ngp7my9em7 nh0aj076nj nj5uswh5ul nm6gxf0ix of2hta2zlm opmsqzy6di ox8aeeyocp p401lcw6xj pokx3qhbla prvv2s8jtb qc3w4nf65l qgabjqw9nh qjuio08h6p qkrqxkvjwo qmz18h9uab qxaw251ceq qz0fjy5ra7 r3di4i1omm rnd25klqt2 ro1f56o9bn rqj0bvwtp3 rs61r9m6cr rtb3ofohj5 s7sep2v7m8 sinbjv1vq5 str0yx6uq7 t6kgirvofl thb8o3mfi1 tj3ukxw6c1 ukmx7hisau vfw57oo4z6 vlgayhemiy vvogf1whd0 w2s6mpywz w6u7gv5bjv wmkjjrzmpk wqlfygyb1r wr249o09at wsg9bn2zj3 wyt8n18tzi xasyezreyz xh29hu4g6t xjcpkilafg z8jgx2t4ue zsnaw1wtez'],
		['Car grille', '17h6kal3b4w 1rivdw9qcd4 1z24e3cwrml 285k50k6xv 4ms0ffymhi h45561s2ns j3ddzun34i pbmtha9u8g xqd8ku8xqv y7v2ogy4e3 ymojzr1j3g yzwj6mg6yw'],
	],
	'bart-simpson': [
		['Face from the front', '13f065sf6v7 14lc43hto4u 1nvd8aane0m 1v7xufa9il9 1vsv1xkfm8m 2atqmanlgwn 2zwtbgwoeu 6f0idov72t fwvipxuzae lur82k0gi8 owov8y2mpu rkoinb7dqb'],
		['Face from the side', '1tt3mz5967q 2eefqfmeovl'],
	],
	'batman': [
		['Oval', '12ngzuyxgd8 18t5sqcai7z 1b5xe1ybuyj 1damtmazn3m 1e9ayqq292y 1gsxltca9s0 1h528ccsju4 1kaa7w93i6u 1oqblwdlc5o 1rvnzhnf1pt 1snn9febhmy 1vzpw3g9p14 223yfrz8dil 29enkncey5i 2esixr7fk64 4388cnleh3 5vswrntqk5 99wrv64qit e19eddb1y1 efis96ot31 ffphepxlcc hk60ibdy94 j93tc6mctj oulvdi3kh6 pznvajecg2 x7brztpu43 ytsahto4n5'],
		['Round', '111j8l3w29z 12s1fofq5gm 2a62e8uga31'],
		['Bat shape', '1operuhwid5'],
	],
	'bitcoin': [
		['Round', '1025ojn27t 12e7ciduxrv 12mw4dk7qq3 17wraxuo9bb 18abwxysfqm 1da5jhxwl4x 1jsl4r24zih 1tkavqpiq6p 202fvm5gorq 23usxi0o334 244jcu65g78 2as602wj2eq 2b1tom1hv3n 2cb0chk2dhp 2cigzy5mrce 2cwnwqx78ak 2eyfmbu4mbq 2gbbrc3bipe 64lut3gcuc 847k90o4c9 8gnjd80oze l4lil7j7iv labsnbnebg lh3b3d29wk mfou7cdmrh mio3wex5ad pthqptlm06 qa9zzq5848 rpj9xh9uqj'],
		['Diamond', '1ho96elctyh 1nqio32p3lk 1sc5h78rj8u 22yapjm2zy7 2apufsefgch 2edtczgj8pn 2f9fd3w4csk 2fa1bbhdvot cg6snpweg6 fdxoxcs5ho ml2ndsipwy mx9mcbe0tc qc4em4sc8j tlfkd7qp2w'],
		['Shield', '13d3p03zivv 1g6f08vm3mt 1gk75bxl6mb 1otat23mdeu 1rlko0gprj5'],
		['Pentagon', '1joksrdyag1'],
	],
	'bmw': [
		['Slanted bar', '24xzmnguczn r3qsuv96zs'],
		['Octagon', 'iqbjl378i5'],
	],
	'buddha': [
		['Head', '1d4d6fj3rit 1g0dwpcil5i 1ijgwlucylu 1lw83cxiuz6 1qbi6b84jki 23kswd9pudq 243xubzl8o3 26y3nlhf14o 27azt34jw94 27ni303e48w 2as1j1zz3bg 4c3f29qyu9 9s5af3ju83 cfbyrhc3oi ff6gxmm4vc hg34llc7si lvcnngev4q t3yhi3yova vgffuhfsrc'],
		['Sitting', '1gw92mo9ft9 2a90yrnae6g k3v4zdi47j'],
		['Sitting, slim', '1fx9wj2kpwt'],
		['Rectangle with Breitling', 'qmeazksetj'],
	],
	'chanel': [
		['Square', '14ixy65lkew 16rzogw7p61 1fijhtg7h59 1g9sxud53q0 1gcmrtgsbvy 1ogj5c4wvej 1r7jirkmbaj 1t6p7b99zjf 1te7mcif52j 1v59ywqgdpk 1wptplu59zs 222jg84qod6 229fzl2qppm 2492567zvkv 24d3gsqh8gh 24rd941hxfn 28h5viimq6q 2a9qj0o5sly 4k80wqngh4 bkjim3lvq4 f394kbjg2i ghkgrk4vqd osb9xmi6se qh8hsmo3bd vu9bu1m2od wcr2kf0tmn wmw6gqcnji'],
		['Oval', '1ate3hbhf3f'],
		['Handbag', 'hoaa4g6b9x'],
	],
	'clover': [
		['Clover shape', '1rlas82s3ro 273bkgvwt7h 73sndmf6dn oep7ymod69 p7k8i99x62 pzape0j2ig'],
		['Round', '4cw43rni3m'],
		['Tall and round', 'mun8mfgghh'],
	],
	'coca-cola': [
		['Rectangle with score lines', '11qtrnxz8s1 1t4e80981eo 1t6q2de338x 1uq4ds175tg 26l2d92g38h 29ai5m5mofv ef711cu693 iw4xnervwl lrz0bug5jd'],
		['Can', '1dv73yxrg39 1w1hx2ima4d 26i5mshzcmp 2dcann8wl2y 3kdl5qwesn smfm6kgmq'],
		['Bottle', '17v3xhl8nuz 1etlldvovyn 1t3dksscxg3 1zr87l93808 h3ah82jxop'],
		['Rectangle with a wave', '1cj1kpyjj22 2bti99exqva'],
	],
	'dagobert-duck': [
		['Face from the front', '1yndsr86h2w 25l3hmatyj4'],
		['Face from the side', '1b58ngr9ykg'],
	],
	'darth-vader': [
		['Tall mask', '133ov9myjdd 1ajgp9087em 1b9nnz6lgcg 1osw9e3rn3j 1qdh7uxobo5 2cezly8m65i 33fsssgcw 8ap6tlet59 bvh3ogi1qb d4q8i9gkih kr1914ocxj sofp1yuq4s tr7zobqmlx ud0nfzzlag vy5nr8zv0b zmkrpxk26'],
		['Wide helmet', '157sxu6lkod 1c3s9vzut30 1z64vcv81mi 20mjgmn6yx9 27ypqnyov0q 28h6s22mxqm 2bjyixi7l12 2dqdljio1t8 g0lxcjlj32 hbkdrjb2dc jbz43772eu'],
	],
	'dior': [
		['Oval', '15iaar0wqqx 17dch8ysp2n 18dbw5ur993 1dphptrszp0 1ffi0zw0pn5 1nhd3qg5iqg 1uj0zx1zrym 26hxf3n3s7a 28h9i883454 2choyni0j1v 2d9fl2os0r 2depu1csbms 2ho6oexwpx bslpqze1oa dfuindkrvc e18it3pso7 i9ivt5xemu raiv2tdx9g ta8dakpdv1 xd8ntkrrfs zdqgijk7yj zxkerrix2z'],
		['Rectangle with handwriting', '19okegn7973 1gja2gvu6f6 1w9sm98iv0u 23leki4rqzw 2b1xq6yzgvr 4xri5ttj64 cxvhtzw03p hyx8czgfim rvdrigw9vb'],
	],
	'dolce-and-gabbana': [
		['Octagon', '199gp1jjw6p 1ep5snhnkug 607a9s2mow x1z23z3h36'],
		['Leaf shape', '28x9uqqceac z4s0yqfd4a'],
	],
	'domino': [
		['Domino tile', '128ndmddxfz 152g7zex10w 16quu4njtau 17h6yw5xbkr 1c0r7n83ekb 1h5vgymkhvr 1inolq7rtre 1m873ffxzz7 1mgv77pkjiz 1q0v4c0lr4m 1q43coefyrc 1rullcb8d9e 1thc6mnfbub 1vhxn1uom7o 1vr9epdt69a 1w2v2s02ic 1w9hntx09ns 22tv52xkrc3 24d2qes6fo4 25d13lswslk 28685g2c1xx 29iekihynoj 2asndl13dei 2es1wm9wbcx 2frqgcta6f5 2heteiys9z 652rbxuwrh 7uzjg02eu 875snzsosq 9fgkohhp4 b3a4lchnad g3uieq15ci h7p3w2npzy h902a9stcb hhkpunjgjy icvvx7616w kwf5dyljra njk3w0ym3g q69so17cvs q6e0nccij2 rdjayvzfo2 rpi15xd6ox td90go0pzv ugs4j2kad7 v3zmjxui94 vl6cfdafax yvkmn7h61a'],
		['Domino’s Pizza', '1912ycqhvsb ciw0ioxzny'],
	],
	'gaddafi': [
		['Face', '1bjn748xxxo'],
		['Head and shoulders', '20gzg2wfb6j'],
	],
	'gold': [
		['Bar', '156orww67no 19h6nnv9xjb 1ihbbsrtdqf 1j0xplcr0nl 1jfhcf18at8 1mhw0tkhzte 1oqsf7uqo6e 2032og55puh 27n186bpj2u 2gisnydalw5 54rve8kaq4 5raf8xi62e 87pbyaoli1 8abl45i18d ckla5m1c5t oo1qvzny1q qoqinqtkfq'],
		['Oval', '8m2isevu4c'],
	],
	'gucci': [
		['Rectangle', '11u2848yjdg 19vuughhvxz 1ktkyj3fbsg 1l145uqprw7 1vcpqy5xti1 1yfi1fox8xg 20f68m12pca 274lwpp1nc0 478iq9k3k lfgos7v03r ohr66qiw0h ttmcie5we4'],
		['Oval', '1052lea8670 11cic3s65kg 1pez9ooznqm 224fmih6boq 8j3yi1gmyw 91iy5xbikk 9cr0hndhmw yewnzye675 yu5xus6ld2'],
		['Square', '1sfrbrupj46 29l13m09bk3 eb12w4tcre fop9b1bzq5'],
	],
	'guy-fawkes-anonymous': [
		['Mask', '16lhchhiuq0 1aw51o5bvq5 1dou2emzk25 1evwwvxynu9 1gm4cm0c24c 1o1x5l20qfd 1oaecre5sgb 1plzmuu8p63 1qtlx8tgzha 1r3tl90yggj 1snnq8n56zr 1taj4e4sg6s 21aj48v880r 21znqn4g3s2 246uuexk3z5 24bf8d34mml 25c4r2t4un7 28mzfyxuaao 292r4gln783 2b87oe07ge9 2bu17eaxwvl 2g1r52let1f 3695w5d94q 3jmfmr26il 4tpv8l1twk 7sj182f91m 89cu4ol13e 9rbega5wkx f61whe56n2 i2loucj6qs m0s9d8fxa0 md3wos1dy mkc2ypg4ii nc0mxskepz u6gyy5uu1q vg1nsbpt2d w9bwk8kayu'],
		['Laughing or sad mask', '13690s58jcz 1f80xwqao49 1mmrnuvyiyw 1u431cxkn7v eg1a76fgnf'],
		['Anonymous shield', '14084ufuh8f mtqtlhspu5 xz3cku5rcj'],
	],
	'happy-vibes': [
		['Cat', 'dhjdysg5zv'],
		['Round', 'alx17lvdqq'],
		['Skull with bones', 'bli7mswl1f'],
	],
	'heart': [
		['Heart shape', '101qfwvqvwd 127djknvldv 15eogfu420c 1c9c6s5t3fh 1dvzk6rvejn 1ekbzvs3jw3 1eswpz4gijs 1g1nysxzjyo 1gbxb9e273z 1hupgh6mj2d 1lba6hu738g 1ma5136qwo6 1qoy0769754 1tus52ehmfx 1w876pk5y0y 1wdgvp4x9j3 26ochpl8jpe 2738j8ioq89 278vsgbdkbv 27bohijskw4 27ynqeue4wa 28qoo6cqi1q 2cmcph4cefa 2ekshwxhvhu 2ewkh2gmhjz 2femsmvnh3l 2w1gdzo8h1 9vmi7nsf11 ak3tl4dsb9 d7zge6wtei dlbew4o76q fjaepxzxnj fqfrtp0455 htdlpo7ih7 hu9fzukft k51awckkn3 odzq1ulceo ovvjsvyvh1 r4i9zkwtbv y3hnda2r5d'],
		['Round with a heart', '3vbrt57joa 9ih8jakim0'],
	],
	'heineken': [
		['Label', '10hdavut378 10ywxjpbgy8 11d3gp1jxyz 12wmi9c6n3r 154l3172bud 15twu47j9xz 16euitduxx2 17b0487sqrv 17cfqnjnrdw 17tri05gwgz 18pojtnnu6m 19jqoi0yh4i 19suqjtm8qi 1a7p41urx8q 1ato35esmdg 1b3yi50lavh 1buzn0ruv3e 1cd0v1s8y7f 1d93vauzr7q 1fbzlrjhy0f 1fmv6f6dbt4 1hfm0hlkvzj 1i7gjxaspop 1lkbfo3tf5a 1lso8trye6k 1mcye2tmha3 1ofkmslffb 1ogt44mpdlf 1ossdohzlxt 1oxo7ev7fke 1rrdymy4t3f 1slcj2zw92e 1sxu9x74p6m 1vq8899o1vc 1w8414dk4zj 1wkbu3ygngh 1wrqvto9nwl 1wtrkyg1v7p 1xrf61d0fl9 1y0bgymjsel 1ysmdqw42r 20hafpsvp8z 20mw5jdl3bb 21ose5ugc5w 21sb77io2g9 22az1zdn7ma 22lsbgge4p3 23jyuocqx3p 241otmaqc8p 242dezk4a7n 25arzux1xfk 25ed0l27och 25lzog3jksv 266kv0z6teo 28jsnxoyag7 28k6p0bhou4 291p70riatj 2dzczjyk8em 2emcpz4lq4y 2yjxu7560n 36qy202qsy 3f3bs8icyx 7tfu03dts1 b3fmimh7jx d1ul36bajw e5ph88g0xu ef7so9hmod f9wn3mqj6j feiish8gw7 fr5dpwdqt1 fugbyhymro ho18buzo6k j4pb705k0b l7z89mb6zb lge4gkkvzg lstlm1d8c4 m7dgmpjmj1 mlr6igh59j nef81tsp1g nh102e8m8a oshxo7nc3e p4zhebmfk6 phqck1vvjs tub6yu18q0 uodhx6sy4w vbl3nbqcax vylq8wz13x xx97py87ch'],
		['Bottle', '103vzrk34r2 1c5blwmj88h 1cxswm3wqup 1plhu95vc37 209zopcge49 249q8rhxdul 24vvylxvzoy 265m6xl9h67 297msa67isn 2e7rzhogu8t 3gx5vvvxur lsvl03nfhk r6631a4h9n tigvbv77oq'],
	],
	'heisenberg': [
		['With a hat', '16ijobz4rc3 18oi7r1ivia 19cj729saby 1es5sff7aaw 1i5xfje5qco 1jcneh0sght 1nqpxb88c8o 1p86ldaecjc 1pqx6d9dnvx 1ufuuwl6pkd 233y80r9tg1 2g1jpc3czeb 2g39fowfkxn 2iegabgo7j gzhn3nbh30 h3s2t6if31 wx11h7hbgq'],
		['Bald', '10fx5olzasm 1arg7iiksh0 1cx1ji4e196 1kj7ghq36nf 1m4syf8jj80 1pbqwqtuze4 1uc8maw2b1t 1v7cvahw8xt 1vtfn26bct8 23jq9zeam26 274q19l399k 27geycjuqkf 363ye4iftd 668g476x11 7gkzgtglhf e1tldjm3r5 xmnz86jqdw'],
		['Round', '8cexnewu1r'],
	],
	'hello-kitty': [
		['Whole Kitty', '1465pggqwvh 15ir1paryjp 19tmx74wkmb 1fwg92tu5fs 1pm2inkf6lj 1wlnil2x3m8 1yqa098cxue 22quzls41vh 24zw9ndxiya 2aa768tw6mp 2ab7awjbk99 2e7clqf6yzy gxuvpldfwb o1dc6v4qqh s23tq9co8k t1yxeuojsx'],
		['Head', '12k4h15aji0 1ptag62bnz0 28kkzgzdd1k 2bmsxe0r9xb 2cxxjkk2d1i lbr5x8g5af xz3wncltat'],
		['Round', '1t9fx3u741j 82ryd5rtky'],
	],
	'hermes': [
		['Tall with a large H', '19n9fpkfcaa 1bbtzs4oncd 1t8ji6zhi6c 1thk0wsax78 252egp41ay2 25nl9ogsyk0 2ehgkkuqz1n tn9q66hjhp'],
		['Square', '1fol5hio7sw w7dmu3igzf'],
		['Rounded rectangle', '1mok6i8zltp'],
	],
	'homer-simpson': [
		['Face from the side', '124l1uou8yb 1in003m9utt 1lxpabiy99z cg8hhbglyr csb8ssa1yp dsyecn3m4n m8cvyhdq7c po175m80y1 s6iyo56eea'],
		['Face turned', '1dygyrljn4a 1k7hma4kjfz 1ruuhu4oeze 2320ypy1nsy 2axnnzesh2l o8ujbxh008'],
		['Whole Homer', '10ee3dqlx72'],
	],
	'hulk': [
		['Whole Hulk', '17h8x85i3pc 21c16z8xxz8 28v33a0bin0 3kmxehm9xc byygdslgrl c4dak2t6vz ktubsgwryu pgvc50d00w rnh32pkbrx'],
		['Face', 'tdkdsj4jxu'],
	],
	'jean-paul-gaultier': [
		['Torso', '10ivdnmjcjh 11bwk6mig9k 11f20x36u2j 17q84yl91a3 190pt2ifmqy 1b0krsnfxdv 1evgvnca40x 1fwu93rxzcb 1kedynmy6ew 23v3mgqhb01 28gabpszvdm 2ctiygfjxwh 6umvz8ab9x 9iznzp7sp i12r2g9vhy lbh7dxi3h9 qo9aalxil0 uyo78ym6ck'],
		['Rectangle', 'vsaojfpx0m'],
	],
	'joker': [
		['Narrow face', '1ljhgtgr454 1xd98pxzmtw 20l4mw5hw8n 258967whavp 26trgi5ofeq 29h4g97zr2s 2bwbx6gmoz6 ctiv3poc2h jvbgjge5mo qsxf5p0znc qxh4ose4ra z3czocgi3v'],
		['Round face', '1dgbcsevc2h 1m6bblfkl5w 1v5zoqrysx1 thutqo7t5b wnf26en2pn'],
	],
	'kenzo-tiger': [
		['Wide head', '11zyvi0q9dg 12btplmpe8l 14a3o5lbbin 16ac073j4c4 1a5yhzqxqz0 1aqqdypuux1 1c5t8pfc6mm 1dy0r1uep2t 1ehcghl8l5g 1epfqixatvd 1garwrsy6f5 1jh7xceswci 1k48j3gv8di 1lkd0d26q0w 1obh0pryml5 1pfz602j2l9 1qq5kn1hfaq 1qx9pfpsdgx 1ru8fr9p5tg 1tmqz33fqvg 1w4mtf8p16 1xnsfcrikqu 1ygzcsgsncj 20cqru5tumh 26p6uhxjpnf 2c7huc144am 2e62j1vvwcz 2gfbiozbjwd 2gjdsz287k8 57eucmzrnh 5ug2dp4ipn 9qnbuei31x a61ls88d9d d38xlnbjp0 e3kjblgp3y fsuphau41w hsglsl1n8p j7rmpycc6l k9ehh1vg7n m4y2bsvgua mn4cblh4ip mra9u93qj0 nqwjpkywef oj01t92pc9 oynmbl0l5o svy9yzg19f w21rpvfhyn'],
		['Head with ears', '10o0o9ei6h0 12w8g183saa 135qszz5sws 164gbq2nbni 17u9y09d5t9 1ds00ktq598 1g31hukqbdz 1xkasujn98l 22nzoom0ld5 2ayfypnrcat 2bfpqlmmyo1 2d4his1rznf 2gnsoh1nlp9 42h4gz6nju 4ogsynd7no 797f1zshe4 82hm4xgr4b pc0qm2mnyy pjb5hqg416 ql4w5u10x4 ry8szm3mvs vuagncdrx2'],
		['Rounded triangle', '28exw5u4ojb v7fq8rk5p4'],
	],
	'lego': [
		['Brick from the side', '124hhjiz6di 1cvrwx6sk18 1d0f1kzsdlj 1g58xsz0o4e 1l6npdqohyd 1vtynab5wjs 9q7mxcbw74 fjpgj7a17 m79xcyfj6i ntxpsw54qj phthtzfg8n xgyp70gffv xpqvrhjcc2'],
		['Brick from above', '13fkxsgt1wm ah0ghyc9fn xu64g3wjyt'],
	],
	'lion': [
		['Lion head', '11l170lkfdg 1218k6osvf0 16evkpb1fr7 1cqfff4suss 1cyjkrwr71g 1lbwdlnhh1u 1pgg8hg8av1 1ps7917trdz 1qkpztlyivd 1qtsvgiezv 1r1vnwc2isn 1wfnc2qps21 1zsoly5beh5 20om2kia6kn 23z8bqnssog 2952wycbk0m 29w8wp1k018 2bnsgg2j8fv 2ets0tehu8i 2fq21kxv8xm 2krdxuaxgn bk7qfiluhm brcax4u3j7 iygtbemk1a lr27ax3e57 o80v21ke1x odznn8g2h6 tig85yy0l4 xg8zzik20q'],
		['Round', '1rl4f5jeul4'],
	],
	'louis-vuitton': [
		['Rounded rectangle', '10qidcktali 12fzfrwqtep 13jbk0kuxzw 14loze1nsy6 16y4bobxqtb 1hhrkujqsiy 1iesmogcmu9 1kksqmulq9 1o8ci6f685g 1pptxm2h077 1x5h8tkb0a4 1ycs2scxb7m 1zxauw2g987 28lkq642pz0 2a2n31cwkeo 2dl88e91lrm 2eb2c9xgnxo 2galnyn0ltg 4ztk37ds3s 5ik0bv5ewx 8cnf8c68vm boba0sfi9m cyi6gl5tqv est3xu8ouu g27i0v43a3 gxcx7z1k1h isgkzfj60h ot0r0fyhpa rdwzlt9op5 xyuda63sbk'],
		['LV cut out', '1008r50939a 1ewdnlrti19 1fhswb28wnr 1n1pr7y38fo 1nffl7ch9w2 1pqot5vdv0v 1pqqswdty9o 1qtw18y223r 1rgxmhbq922 1zkn773ld0n 20qlooiixsp 216xbgrrfz8 21hrnwdzx7s 22o6fy5r5f0 264w7edfvdh 26oyursan93 27fb42to87h 29mac4ltxqm 2bpokzy2wbu 2gjgsqtwwkr 4x3xhhujsr bbw0mdcakj jua8tzyaq9 ouovzun5eq pxz9xoi7ft si8h2p6ptp umt815ren6 umvkalr1qi w82fc5ssa2'],
		['Bar', '128812p05jt 15ha4k53eqi 17ieho17yz3 1e05qhtwqpu 1eazw4hfr3m 1n5fa1blyha 1oezf869n0l 1pcw18sw6bv 1q24my5pcku 1tjnrwps8zi 1u8qdl0c1t8 1ufvsk5tgd0 2653h4crc00 27b5a773m44 27nn330imxq 29z2q7nwuxa 2b56lgzu2zd 4qm1tnhe45 5gidt7lucy 6vnjucnui ayv5ui32rw az925z8jyw ghbwx5bb2m i8xtyueq2s ikpifeiojq ujvo35q4t0'],
		['Hexagon', '112l7yjpwkl 13mq9jkw0cs 164dmyk8i2h 177xupsnzer 1kd3m1f4rcy 1vubl1jx6nw 1w40he3j0cz 1zcbb3yy04x 216qfc1dae8 21dcc17q5l 220t5fdgvl1 23hw6md6a10 282zoj8unxs 29kq2fmpywp 4ets3vcymi eucueibglt gsfwegkkgm oaje8msiq s3cmlpzmdt u40x4vqwcc uwb1aqjq7v z3ueftccfv'],
		['Square with four symbols', '186v22gxj4v 194yl27xxvf 1dyht50brvf 1egvael54nb 1iplg5eck5a 1jeqjp3rrrd 228tzhc7j0c 2434k8td6qj 27z45flblar 281tl24olil adivnw9a8z lp06f6hj32'],
		['Two logos side by side', '112nuu23tw9 1hztzzuraom 2alywqya8xz 7khisbcdfk 8kl1cn9f4v i43ies8nr9 ow7o3klapz sxmns2wth0'],
		['Square with one large logo', '174q09voya 26n45x56hwm'],
	],
	'mercedes': [
		['Badge with MERCEDES', '13pxq2g6tf3 1n19scxqklt 1o590bzv07i 1sk93dplzco 1tetj7l9rpa 2ejsrp7kbx8 arc9okjzoo dn9gvzknj5 f38b4ukxhh'],
		['Round', '11fbc6lns43 1hyt95ue0ua 1mhd46jme52 1phgkgwwmur 28kma4fsj4c'],
		['Car grille', '1moqi0ql9vo'],
	],
	'mickey-mouse': [
		['Head with ears', '11xx3xgxvx9 12k04tlgabj 13j8u5wb723 15l9imty924 160zm6zvogp 16nbofgj1em 1c9r4gas498 1fon9003djj 1rbyka2m82m 1ua9493awox 1xa64asn100 8dau9dor2f 8rgj0prqxi cyp077kaha'],
		['Round', '1ckrsrnqp8q 1q85gc1wbu9 ld0u907lmc n6yb68qt0n xpe7hl1uwm'],
	],
	'mitsubishi': [
		['Triangle', '106jeoyz7uu 1478r2luk4h 14b4nesppby 16bpalcz2ml 19p9hfyxa5 1de9x7otzb2 1jzeip8o627 1rp3workci2 1ry7degfoa6 1tbcbx6qd32 1xdcwnos52s 21xh315fizi 22mc3xjgzq3 2blc75bo3o 2fmrdrvsx4f 4n9jtkxqzt 4skq5p4ltv 55o79ojcz9 5uw3jv6fo2 65fpdgcec2 e2d0mfs9w4 gdd63j7g5r hegtnpqdk q9ccwiy6pt slpn4tb44k vrqk6rutt xl0q1kz4sd yem6i3wr2p ynyptbiy2l'],
		['Round', '12j4l4ivief 1xobcg3f5ll 2bt8ao34f7q 2cy79on4hjh 2etlq1licrm 8m44po7be3 tsraf3l78b'],
	],
	'my-brand-skull': [
		['Skull', '10xnstah705 10z5catwkaw 113h4pgn9vi 11n8mn6pj3p 1280rywv98b 12h6mpkbs4c 13h4amniqn9 13qutwkibv3 1466uy2sfq9 14aq1ed2iyw 15679490p4w 15p3bqr20tw 16b6zsxy0e4 16riq5aco3e 16vr2vh9y7l 1810scbeuo2 189k7wwxqzy 18l83dd25fa 18w2fuqind6 1940kr6lrzu 19rf6va69df 1a5rarjkae5 1a82g0n9nzh 1a9q3lvu6zf 1ab7eeyitq2 1atdwnlmdek 1b33upke4bv 1bei3qn3hva 1bvza2mnhuf 1cxd7fsyolq 1czjn302s7f 1d6kvxlmy8i 1dto33ohjmi 1e4ddqy2kow 1e5bqcqhnps 1ea3ydjvazr 1fefygfetw8 1fhdw3vl2se 1fmb4uwn1mz 1g17yltjbbp 1grl96f2op 1gskakxsyco 1h8021iq32f 1h9k0xlq1gm 1hhan7bawkm 1hqctu7bcxd 1i12j7cuwp1 1ikdkasi1s7 1iyipbgmgv0 1j14217vbhc 1j3yhi1ejd1 1k50qw9i77o 1l1rhju0ign 1lawgh45gk8 1lfbxkn9xbx 1lyj9gsn61s 1mozvjd07mt 1mslwxl1yra 1mvlzzdwcki 1mwpmu302ym 1n01f2wzsu4 1new1h3srnr 1o2ifo46986 1orc8lgwxpb 1ouod8p9vty 1pw2xjifr8j 1rhfu8hxror 1rx1ctr3189 1rxpls0pcww 1szi58jzj49 1tsjowz4n98 1ux0z8lch2j 1v0yzc4qtp5 1v76fi31zxq 1vtbhb99nod 1vy8v6lbxwo 1wc5x3vle5v 1wjrsua291a 1wjt6mkkvf9 1wwfcj0d3v2 1xfxjc6mtvm 1xv5xhds05a 1xzy792ea2y 1yp0xjnhbei 1z1hydhy04u 1z3hz172k42 1z4yrbj69az 1zqqyuqvnfd 1zriysg9d1j 20ni47olt5p 21hue9ttkux 21q3ial2unc 21qhg0tg1np 21y5ym7u88a 227d322tc27 22bab030wxd 22hugyl5bry 22te6rf8fif 23wys9vsiuk 247988hk1d6 24xbdxraq9q 253ynhs2cgj 267tq127szl 278e5zcjtur 27v5qj5lffd 27xukfrye0n 28al5313cl 28hio4n0b6 28kkao5pw3g 28loavax7x6 28pisv0puuk 28s3u3py9qj 2952w4o5nau 29r7xc3s20i 29werhsobi4 2acr3cfzilc 2al2exbsy09 2auhodtgzed 2cheu8llk1x 2cqnbjny5ue 2cv47571wp5 2dfo0ha6fnx 2dg27dwbf14 2eb93hl58c 2f90pn4u5fe 2fwobrcqsy1 2hxc4qg7w0 2s4dxwotoc 2syjkxe247 3d127c1432 3vvm2jwr3z 4ottnide7k 5hw1m4vpgb 5ktenro63 5m0emkmui8 5rk6r8kkbv 79vr30t8l8 7c6l8o9wl9 7cf8zxm7ej 8vz4oly0pf 8xfcqikvsq 8y1dep67b 91ndk50539 9blo14e2gu 9kxb6eva0t 9wrs5bk581 bpw2njtwpp c8glr46oho dctk1pxap dh2by9s951 dximv3rshf e47azieoyq ebwn8h122u f7fuqc4tas fe36330k8c fhnwuaag24 fr4g5lenn8 gcu1u2e788 goj6sbplyh grcxhhbylb gx6jd19x7e ho6zx4svnc hsl213gtzl i9tx67uoz4 ig5bpveb23 je6q9kx1qm jewb51265n ji0kki3bod krvyxm9ht2 kzfupv15zl l062ozy945 lfbbynun0v lghxmmq67k lm8cmucioq lu19w3ans5 mgo9d81r87 o8ivso19sk otbz3fi4lj p9zhqkbdo0 pgkpf78ev7 qwt3701z4b r817xaces0 rataz8hsri rd1at5pl4v rnschg07r2 sbvyspl8h5 t202gzg26m tf5raqc3gn tmbn4xyk67 u892l9cvon ugk5tl5v7a uuih0wjde5 vjf9m3729t vr1zbpdwhd vyl2v69774 w6bkzi1wv2 wl9tno3le5 wndd6bbm5k wvog4bft08 x9czkig9al xmq93wih6z xxu8esnxsu xyuqha62xx y4c78eqzh2 yr7w5gqdz9 zq25vlui0h'],
		['Evil skull', '1hpwwrhskdd'],
		['Long mask', 'nochh79hd6'],
	],
	'nasa': [
		['Rocket', '10o4rb6fsn 10qivxim97 10rxfne7ptg 11220za3c2o 11o4fp9z4xo 11oc7i4w0qz 11w54rty9kj 12ezqdisp8x 12f6rkkl49c 13b859cg328 13d6j82q0f0 13rjrs2gcy5 13uoildbfue 145sz4xykop 14rjenqsw5v 155mtm2oxd7 155xfhp0yoj 157i7pqxv2q 15omfysggbp 15t99r6hy41 15up8f79lpf 16ghm7vdwu5 16r2ix5dtqi 16wbqkpgsc7 16xu0nhh69t 17flkv7rafy 17ieuar28m8 18c2a1faf2r 18h63jdnzk 18j3pruj8ty 18nr6qvbd9p 19m8gc268fo 19v2eggutic 1b1l8jgm0v5 1b48vscpyjr 1b998wviv1l 1c4ayn52goo 1cdb3nxg8hx 1cydlpr7mwa 1d3frnmvb8z 1d5tk6wvd7 1d79due0wu6 1d8vnve2k3n 1dwgoiimyb 1ef9qnscql4 1ffyweews5z 1ftddtjs1ty 1gprirvjv4a 1h06fwvfri 1h39hfgo1c1 1hbhzgo52ep 1hhqpn8t6vy 1hyb4y4vjq6 1i17vizsh1f 1i3224djtmz 1i59obrimp3 1idregl7u5b 1ixawyjlc7p 1j34m3iv6gb 1je3wwmv6w3 1jeq12e1z7z 1jt35zf5nh8 1jyhp6puz1g 1k06bg9wyxc 1k41085kj3q 1kcch0eveo7 1kes0q9wyag 1lluln40hdk 1mf6n2or37q 1n1ior8uxyr 1n97wr8ou6c 1od1e50okdv 1ovzhmpl6i0 1oz28hoqmm 1p2pl5xbv4r 1plvzmp9tgy 1pug5u5czt0 1qge5bu680t 1qnz8hd6zmd 1qtpwvi763p 1r5lwca90y4 1ri65ncm5ah 1rn6439g2an 1rt39zjwc0s 1s4rk6fpl55 1sidan8wbdw 1sxrcubmmlf 1t3kwnsbs1y 1t3nxacmydk 1tcwgaq2i83 1u1o1hgihh6 1u3rzsl1t0w 1u7lenf07p4 1us6x3k44xg 1v9fl1ym0tj 1ve6w2edc3i 1vezw4hlyga 1vfvq9jg47g 1vzt8joda15 1w26opql04h 1wfz56mhpxn 1wqdh0i836d 1wz2wl68cpt 1wzhnzh2r7 1wzn3g17quo 1x0rkv26odz 1x35dmkw2d 1xinxtxfh1e 1yebheo92wc 1yhtejfkil5 1yq2bq55slb 1z0g695tvin 1zri19hxgqc 2025uh47hvj 203wygex6s8 20k9g7gv87v 20ogeksfx3r 20pmomaq9b9 21vyaojoigk 220iy41srat 22tm20vgvt2 22vyo9s4as1 23jc9k1o11s 2414yghsl2n 24ewthr9113 24nqft2sfdf 24r27taeh70 24zlkmsepoo 254e2ht6nw6 256yw360q78 25j4ylb9zgj 263yzr122kb 26iig0jjtf7 26lct16mxts 26r1fygsxmh 27dye564xku 27qatr4pknc 27wd90em7di 28dj7qwq6yt 28uwcbvdojq 296zlmncph 299ebnkgjez 29ck3c599qh 29h35tlx5xt 29qfkadg8qr 2axrwrnxlhj 2azx2y8bs4 2b0b7hy8zgx 2b0twst2k3h 2b8pf22mou9 2c0gjqikvcj 2cwysvioc32 2cydjy1a15g 2depdgov4hz 2do3i8z22zx 2e4zyhw22y4 2e507r36q8y 2erk9dw555w 2fs64jij0ox 2g4mbey9rsd 2g4sjzdmk0d 35qc6sam2z 3i6k5ae62q 3snxh97n2p 3wmjldb2b2 3zfv7vwiys 44jwzuys0s 4ta9ugtrxx 5374opunzs 54bwyri7od 5db8jtn2jp 5k6e02efm4 5y80czbk9f 6a1ngi3qth 76yjxhyvoe 77z2wc3jho 7kmwfjjqlz 7lkdl91q7h 7zjjn1211q 80m0du2a8b 86r1lfoa6x 8j0txa8e65 9mtlh7hfto 9ruafwe54q 9udofv2nr7 9yjbm5pffu akee4s8jlb ar4ur1zw73 ayzyn5n5ej bbwf7egcq2 c4zkvx0sbc cg84akl9s4 cgfk03vzga cny3zjbfjx dem3rgivdn dz4g9a6i7p ej4nsi24tp ejmtbcwq14 exieudxeuf f5bdshgqj g1d57xqd1r g9enfj0q1x gi93pr0p38 ip8sg4w1n j23vo3f8s3 j24hl9difw jdt2ric3oj jene6g2hvs jptsr3o6k3 jq99mjh8h3 k53mbek3s ko55en71vn kvjf6zxt5t kxlsp3in4c lh7ei7g958 lxg74tcnd6 mpuyl218k3 n6kxsn1yw1 nu4d730i43 nylxbkzdse oo8zy1hd4p owhw0802bt p25hgusjn q2bj300qt7 qccn63abj4 qea9m0gpcz qn6pgulbp0 qnx09peiw6 rp2iwb3s9i rq2pkwmbz1 rq9afi0k20 scntmfyz7r sdp4m3mejq se08qfulhb smjfkfcfr spebp4bjff t9mv1p610v tl7l3kw4c5 ttex6hey99 u1uhnxtnis ua99airzbn ueqej3wtgy us1dsn6gvc v024i41b4n v06t88buie v5vhxg5kcp vn8ndfuyxx vpv6l06fo2 vteaal8bmp w56rxlj9wq wcm7g17h9i wjgkiuyd7 x84e5pedzx y4ieuw2ktd yrsojghm2u yv8lexsf7i yvn05q8awv z9vz0ak7m2 zjmg13oife zthwt6ej74'],
		['Bar', '1f6arpyie0e 1lc9z9thjqh 26a7gymbdrj 2aah7p9w1kq 35uzvsjxaz ea4u90v71p f9knfqvrrg'],
	],
	'netflix': [
		['Curved bar', '107qvqold3r 109e3zq9kts 11cts3fc6br 12ago87stzy 139ls428920 13bqfodvbkh 149oqww8975 14bis2h5pm1 16tflap7s7u 173janbry80 189dzbeglx 18ixaaw3iv1 18vbfh6iv19 19bo3dbho7h 1apilcxpuou 1arf5derpfb 1ayz9n1dniu 1b3fhttrror 1bszqz7psh7 1c31mlcspya 1cnf4v1i4b8 1d0nxdh02xv 1d36jj5tw6r 1eaee8y368s 1epxg35lhhq 1f241965bjc 1g0e3whgr8t 1g412syuilu 1gb1lytr8oa 1gctk6w5q35 1gsrv6gy4iy 1gym1yoktvm 1h6lzqbhymu 1hkz3i1h5ky 1hypl2qdsj1 1id1wz8osuo 1ilc66r0iul 1imvpose23c 1jo0pha2rqa 1l8wzjljxfh 1m67z6wa2tb 1m6vyng6l3r 1mrwct15rvz 1mugltex1l8 1ogo0v1u832 1ogy0wt1xf4 1ppzr9li5b9 1qe6d4bofrm 1r3ybfx1jqx 1rlpmlko328 1s6lrukxcgc 1toiiai61c5 1trgld9bekh 1u1bjbdhg3r 1ugo3w70ijl 1uhl4fne82j 1vpy3yy93qt 1vwgzypkkj5 1vxplu3gomo 1wptbsaehkv 1x7cogzv4qb 1yyqo148eq8 1z24odf45e5 1ziavx8hifk 1zjnjw4utpq 229kq3g3ptd 2362gbtc66x 23fvmgkctzu 23yu2p0ervy 24qfm3nd7p2 24xywchce1c 24z3itanlzs 25ea0nnb2e3 28m52hbb3q5 2c6rxgl9oc0 2cmlnguggut 2cn987ld9gh 2cuvi53en0p 2d8yax3ixup 2e88t2y7s47 2e8uj5twkiq 2e9sx5l663z 2h1w6uf2h6 2rjfbucqem 2xbkhqt72w 2zcias5635 3rx3n6vqsg 40vu46fre3 4eg6sa33jz 4u8u93f8ca 64g8tgzqx 6wkumbq3ze 7dp83z304s 7ffvyvtxfb 8z4vja9u3x 99bz6x5eh aoy5skqss0 ar2s93bfz3 bk422utats bzs6vh0eyf cuuzdepo5x dmn17xrgtm dpaunev1kf dqhwv5143z e20ri6tqom f6wxe5yqoy faz9rtyq4 fzguigbi8m g9xmoc3f2u h652d5dgp8 j9kq4f3f86 jm76nfjqtm k274x7zqzb ktkftiun9t lc411uu2rp ngiu1qpe2g nwycya4o5i ny4ivatomg o3n8k1s6g2 or747z5vkq ovrzr2e5ro pm48cz0l14 sqmjzkd5bz szexgux5i7 t12uy307yv t6pfj8ust3 t9hlnbv5a5 tevrergbtd ucel33kea0 w7rxaprywi wb1nvw5qkv wigus4he09 wod71vejm0 wtdmgub42l x09ildm9or ylwwtv4ajb zos45xnymi zr6f0z5f98'],
		['Square', '2enesp74rta'],
	],
	'octopus': [
		['Octopus shape', '16ptnka8j6v 16uj4cx2yw1 181jfjwoyjo 1decebuhzb6 1q3ch08euu2 2d5g1iqeetc 35and8tlt7 5w52aba8ul'],
		['Hexagon', '1g5j0bxychr'],
	],
	'oreo': [
		['Cut-out word', '15362vc5qer 1nslu0vxq4k 1tcfbonwbp7 1te9kmcutb2 21k571s7csn 21qkuvs3tkl 2em9g27cs9r 2facbde19mo 2fzrcrohqic 2u1t39jsac 4l5diufd8r a5so35awm3 b5ynamk9rx f9nobo2vjs fp9fskpcgt lcguhtfv77 ruovsj2bgv vw5yaedq9s wum533k8kw'],
		['Round cookie', '25e1rdo6ofo'],
	],
	'owl-panama': [
		['Owl head', '10cdmms30e1 10naxz9v62t 11w0ojx8zhj 128hsbwejnk 12cyg5a9gdj 12odzb0dkot 12uc2rgat1v 13578aa64va 13h7nb3zrlu 13ma5xk3cu8 13nn4lxmd3s 13qq602j66i 14167pezc7v 1449xdrpnso 157anw5xx8h 15g3t1sskop 15iwzqe4w1e 16egphirr9d 175pfn5rfd5 177b1ypr4qw 17eqgeu6urx 17ox29cwp0p 17p3ofj4ihi 17pz3cnagca 17x48j7anwn 18g8ahhez5z 18pgyyazmxp 1917ucz4dry 19gnucho39a 1a1x9s4ldid 1a58zsq0c53 1acf538wo0r 1ahhr80twtb 1ba6ofjy8wr 1cfg2n1klf5 1dn6a5q8gts 1fknb28z39k 1fx5n7uopbm 1fyw8je1sqr 1g0kpoqu7rb 1g5b2o1gsvk 1gie9a30uag 1gvypsr70ei 1h28z1iru0 1i8f3k5ojsd 1ig32lzmlij 1igrbg9c095 1je2z3y1myg 1jk9zkm86vy 1jlggqnjamm 1lgfvd9wir6 1lku9jtiqc7 1m0tei5yh6z 1m434pjnid9 1mobmsrw7ki 1mxwlurytxh 1nbtat28pdn 1o0e7mvbtpw 1o0kauwtms 1oflhm5gf7y 1om3paec2gb 1opt602fxwq 1q4paugosxj 1qi564andxz 1rflzefqoha 1rx7v9fsgh7 1szcp0qii0t 1takhe2u1z9 1tge5w34ovt 1tiholq4x5m 1tlz3tfclod 1tpu1tg8cva 1tww2fj0t9m 1tyxpfp2z38 1v3kyzd092g 1v3y9nggwpj 1v5pdzhxhk 1vgb49h12yu 1vhecxr8wyp 1vqznmm697e 1vtcjw030ua 1vu3i25mtw4 1w2di83pr0q 1w4c36wvj3x 1w9d45plhod 1x7m4fdeo8w 1y1jefn5b6d 1y4b03p7t2k 1y5vsd009a2 1yjdsa1ku89 205tn15ulb5 20ay4tbj9do 20l6jroei61 20nlshsqspj 21v2iq3udqq 224thsawkew 226o38sdppy 22ospnvp73q 22zxr3qutm5 2366kti7bgk 2376mhfdzyc 24ms9jqrso0 251my8jnxfc 254njge8bci 25ha25yudrs 268qdexrdd0 26dxc6aaw8u 26tx28rj986 26u975ear9i 26vyw0417op 2780ildupxh 27g9t1xfmks 27jqukdupo4 288t3oju9k3 28gorlkvup1 28jgwj4oi6g 299rueyctvy 29hzyagmuwt 29rfapt3zhd 2a8z3ik34a6 2algom5b0wp 2arfqny8r3r 2b7zxxmt7b 2bbg0knd0n5 2c2kyze8s9n 2cxeuwcr5ku 2dxjwfbgl41 2e53m4d09cq 2e8sy9qy15e 2eoa0cgurl2 2f5g8jc20q0 2fh634scxri 2gc56ie8b2i 2ghml8yjozc 2vzaun2rvw 3cm6mqj5t 3gfuc9tfkc 3kbybzgztz 3veyopmm8l 427j4x5zbz 59nrfdr7nw 5dxmcdxj0b 5jh5qzmyqr 6erkz4hnfe 6xrz969f8j 7fsa2qzeiq 7jsl4qqkv1 86acpviqjk 893ybi0n62 96d74j2j88 97xz6oz2sr 9bnytwvo4g 9o1uvu4tut 9pffkmfrtq 9wqups0kif aog2z0trn1 axxj0byd5v b2q9e1bot bc03tveuy0 bkfdjjmzgx bm4uweozoa bum09hc5xa dd0wwi83cx ddlvnxopcg dspeocjh1u ebv036kh8l ejfg37o6ot eq5y5e4omq ersbdsw4uo evtof1byiy f4dvd5kl3a f926udm5vs fbwk828527 fg8i40lm5y g96g6baw6s gfybgcwzhg ghuc4ggpo gl3lunsapx gyk9orydpj hcfzr6ntx9 hdj331ouug igb1ijtw8c ijdhbqd6xk inizfcvsr2 j2q5ytbmhr j8uswa5qb8 jeqa6exg70 jtkc4ozxhv jw6vm0l3ew k1fet5y3ht k38r0rp65f n28ez03c8s nk4nw0p9k5 ny91414gso o5yvaovb93 ohnn6z96ci oyl25zbuz2 pio8btmycn ppctojkjgo pv2zfw5wbr px8f2mpyjf qpum66393c qs4jzm0wdr quu97btc57 r1bp7dt3sr r2i7l2x2iv rtbk7fnfdg s2ncya2gh9 sl86jm3ub6 sn62adwujw su8pug46m4 t53wt74f8u tc0opte7de tdrowz6azg th37ybe4o5 v8nsyqhyn3 vn7ei3yu5r wjt5ezq4vh wo8v5mkjra wqbufe3jgo wuf7zynu2z xnf2hndfcf xphba2ovg9 yu9sd1eowq z2t2ye9gbj z44wujjf1f z52phifcwb z8h80wg9wm zdzu7ked76 znclep3oa8 zt51ivdold zyd8bi5p2r'],
		['Whole owl', '10id1bjn6qo 10vdz1yg3bj 11t0c25ldn2 13yjls59i19 1bu38gat4d4 1gjqr2kwvif 1grravu3uyy 1qdoq16vq8j 1qj7qrs5o8f 1w2o7uac0uk 1wmv1sp2mbw 2524a4o8cps 27ekazh1z4p 289tpm9c2kz 29bed69l88i 2a47w4meswi 3xpicpbtbj 6z2vcn1j00 8zhi0kg7xx dj6oa4y2jw ev87e1jr35 js2agh3asa kzn1wy1ur3 lhuotvyrx1 pa00o6kmbs ptv8nc6j0l snyp9uqxvn uhhzmn3eoj y4ataqabez'],
		['Only the eyes', '1ews5973izb 25j8n6wp5tl 2n5bgopqj1 ce2zev7x64 lu7msj8p4w m7fx51carw wctz2x436r'],
		['Owl with feathers', '2gkcp49nzf0'],
	],
	'pablo-escobar': [
		['Face', '1lyk8jbam4f 23lhahwucp3 28h6uph8z9o fkmnldtvho j9siwxxj3b ljtw8xuwhh nrf3j2rbb6 putxxper6 tdsveu6dw5'],
		['Round', '12xaiaifn18'],
	],
	'pac-man': [
		['Round', 'hbqo1ylrc4 n4ksyl1iod'],
		['Pac-Man shape', '14umteggwok 1rp4lk4y3ht'],
	],
	'pacha-cherry': [
		['Two cherries', '1cx7mhl59u4 1qsio2a8xx2 1ut9x3rcuue 29cs9qyaav3 jqax796iw1 jtl4gigbjd'],
		['Rounded', '1rj75aub5i5 2gmgjgni1us 2ngmjq989k'],
		['Round', '1zr9d7fxre3'],
		['Rectangle with PACHA', '1syhnt1mhlc'],
	],
	'peppa-pig': [
		['Round', '3ptjjmwwsl w036w4157j'],
		['Head', 'd89hr9ignk'],
	],
	'pikachu': [
		['Square', '1akrkuf6jgl 1xps1suouok 3a78dya65q zulsuziv54'],
		['Head', '10fmghkxs1g 1n2temkj1xa'],
	],
	'pink-panther': [
		['Wide head', '7iqum3ncfj mqd1raicjh qkrdf3rwu2'],
		['Head with ears', 'xh7swani6v'],
	],
	'pistol': [
		['Pistol shape', '1b4ott39i8o 1gbr30s8s08 1k3qjpx81k3 1m21qblwg2s 1vkb20r8wm0 27co7tiovmi 35a1b8nid3 g4xd68jr01'],
		['Rectangle with a pistol', '1g23g7uf7dn 27ghcmt0suw 289lanegqfe 2bfrxcanvrj na2wz10sis'],
	],
	'plata-o-plomo': [
		['Bar', '1r4lsmfyx4y 1yz6dm1qjih 2am7yr0ufqv wjrvnj4b4r'],
		['Square', '150i8o6otay 1awnkfb757w'],
	],
	'rabbit': [
		['Whole rabbit', '10ogtl6znxk 15xrdvm2boe 19fcsb8ys48 1lbthlg1lnx 1yfvi2ybo0m 2ctfgk0t2rb 2eubi9ew6yq'],
		['Head', '1trua0evbis n5mdyiz5nv'],
	],
	'red-bull': [
		['Octagon', '109hdnsx1wc 10gm6p5puxs 10xxhyrmcsp 11ebuqvq1r7 12pqwsikjcq 132g4da5qu1 13sctxfaxpo 13vwd5btew4 141qbgqeuwv 1452yy8y77p 15hrv1jti95 15koh6zqlmb 1687icd3n1t 16jmhdt2axj 16pmiiy9zz4 16qmstxd7fv 17o833if2sk 17uh2z6qb2m 17ysie6rgjk 183z2l7h0t7 184lc3zo2pd 18btx04a5hi 18xpwhvzktr 18zz6hfyj6b 196dmx9z32b 19cc8boeny6 19d4v3rn0jf 1a4rcaszth2 1aga76feuvd 1aqtkl8gluf 1brjgt2fi7q 1ccp7hhpr8d 1d06t2paf03 1dh5lscz4ei 1diytcy8yo4 1e2a1b019h0 1e99ujpzum 1ej0wtddhfx 1f4d3i5bh7n 1ffso9nkyq0 1fn6fl5o2kp 1gegnedwrya 1geiypr5fqw 1gff4dc8bo6 1gramwp5j6i 1gutc5iawp9 1gym9e26sx6 1h62l3vtc1f 1hf721nzjqa 1i105ydb8he 1i5qmvqfapz 1iioy29cku7 1isz7a3o6q2 1j0uxzq0sz9 1k27hf73nks 1k5tb2w8a7g 1k8jbq97w6k 1kexj9d0np6 1kmtse3042d 1knder51a 1ks214u9cyg 1l78zjn66zz 1lhj0vsw9v3 1lnoj5x5tty 1lnv8tfjmfl 1lrzk0i1smy 1m4k3agbr26 1m4vuzzv3xm 1m4wttbxzwx 1m7r896gxht 1mi0kcf2pm6 1mkx9p3znzb 1mtx8lftt28 1nebzdww9da 1o53ym3yp5j 1pfimwut7fe 1pr7bjtjbxx 1q63e0ivyc4 1qi3mjqhgvr 1qmxerf8flt 1ri9u5t2ndy 1rlvomdou2h 1rsl1dcxkxs 1ruu03p86v4 1s273mhdgie 1smee53xyop 1smxnq2h46y 1t3pqravc8h 1teeo83imku 1ts1cgxvtuu 1ujg22ju9pw 1ujxwjd0ly8 1v5p1gr2iw6 1vhll1az98l 1vmthnuo636 1wojfyv1urn 1wwz7ft6gy8 1xdd5hu1wbi 1xdlvweeecb 200g48236lg 2094f95z38u 217o4j1cczi 21h7qi7qtoy 21x2lxfyz60 229a23lmmr9 229vkwi1w93 22l2oj2fqg3 22olmpnmp6m 238kextqt68 23m3gd6kz0f 23y0bhcoyaq 24uh5zdt8x2 250gwle6p2g 252vrpae8uy 25deakdre83 26pxjk2gumk 26vcsvvtic9 275yoayo7lx 278j52t85e0 27bnca0i0n6 27n56n0armx 27v7ny8wrut 289n8uqvtng 28dfj4cw57p 296xvbhwnui 2addm46fr5g 2ahkdrgpfpj 2aleoqjkb8m 2amm1e620yn 2ascs7fwzvn 2attef2qvt3 2atxmqkf9gq 2bkf2l7ezt0 2c1ly0u489h 2d75ipta7ki 2dws0kx8n72 2erdp9eqb1g 2eukvzwvbss 2f3u5ydblnj 2ftqjbnwqqy 2xvog8cpak 2y63rfotqf 3384tpcqfg 3dgw3apxyf 3v003tbu9j 3zzl2qojec 4q8epgbwzn 5duoeaquqa 5lh3un946m 5r3h4x0xfj 63dc8kz4re 6hm44djqyj 6kklevhmpe 74ngfqh4jf 7dslm282t4 7sono5mr98 7zcqupd2i2 85hdfgj74j 86r25p27lw 8b6ogswg5j 9b8hq0ryk1 9ffymzdscj a4rn496nkf aqpggqxzzd b28ggczuxo b4akzejwug b64qf6rdgs bg3psyaivk br3bsg7efb c3t2puy9qh cnwwbwvm4u crwz9v9a49 dav4hhs4ma dfabjb3oea ecbk0fjvmh ecoe5rh043 eea6kyyzz0 eforft5f0m eswkhmw41b f9otme6f4w folv6poksq fwt1ccqrzy g310382yhp g9ejs5qdwo gfu4qt13xr gvm1xuw9hj h3sfwottz0 h9pr96wyzw hdma3epi2b hgvhm08jse hn1fzwdj2g hy6ydriiry inmh34c7g1 j3o1vww13 j6qymr1tyw jn5nj6qigi jqbx9ohc0h kb6gzqqam6 keimzxxi0r kge779dlx0 ktmxdk6g4h l6n7jyx60r labg5mzeal lobs552jhs lp5pq70fxs lsmxlazamk m556urlktv mtlula6i4d nk5el544r9 o6dpg9jhvc o9b16fney0 oa133lr4qn pg8uhrfay pq4zww217i prw4z1gey7 q1wc4o074g qnvz3j1c3k qzwd5i0p25 rcw4198fdn rtpluiz2hi s0xisp92lx s8u3zbzs6m sytlziqzw1 t3fbb1bial thnzkjk8dw tihlvd8w3a tku16014qt tm1c1t3kxh u8o1hqvvak udyo14kn7c un5csrle6z upg84tn01r uykaz9jzs6 vhaf670bdh vjxveoxygg w1jkraypjf wcn1jylrb5 wk2s8tuk9i wn9ic5yp9d x44sw35r40 x7feme83g1 xazhhvfmsg xj3lg77zcc xm4g5hu3ny xz6hsfb1c1 y9u4a20sld yfdg7jlb3i ygwri6dkoy zavoeh983e zcir2064fl zh00oe0zq3 zj9l0kegbt'],
		['Oval', '16u2ywmfx08 199za5s9pf5 1j06gk3c6ss 1sidjt45sa0 1ut89kkfbos 1wejuq836um 1zuqjz63rai 29pdgkbheoc 29q9y4fmtzj jx2ann989 t2y91glsgz v9vixax5rm wrcnxqkt7l'],
		['Long hexagon', '10mie0g6dmm 1rndm8uqgdc'],
		['Rectangle with Your energy', '24qmc6q7y6h'],
		['Bull above the word', 'pw5xvbx2eo'],
		['Rounded triangle', 'ka7bcqtycl'],
		['Tall rectangle', '84zc14za7c'],
	],
	'rick-and-morty': [
		['Head', '13a3ijmmvo6 1kvyygaxk1 1wuizr3pn77 f5gifmq381 zhyhivlkkr'],
		['Jar', '7uv6gzhd1c i6l02d40fw'],
		['Square', '1reklxrunr3'],
	],
	'rolex': [
		['Crown shape', '115lv8qvtw5 14sgsykpzsp 1640fusd3kk 171h6gmw701 190akmqznzj 19c2xmi2s7b 19eltoj0etg 1c2idyfgrb5 1c7ls2o2xxf 1e2agp9z6x6 1erwrudvzj3 1ex2npsie9q 1ez184e4tdf 1g5e7cx4jw6 1gz1sd58707 1hm1i94jyn6 1itoxv42bhe 1k8zp9otf2p 1lxfsijvzn0 1mbvlrtu7mg 1mndikhbhlt 1rb1yl06kgt 1sa3xucjtqt 1u82a6tdc47 1va6h71qfjd 1wv6tzr5x6j 2063y0ezn79 210bxdfgdhc 23q64l3w6gc 24wvtkfpegx 253wm6001vp 25or1lrpc1o 27hebdatbpo 2a84oaxm9cc 2ace0x63t0y 2acwmelwbjx 2aozb55yhzk 2bp7aonqs6 2cg5hgrit9x 2d3lbhybyp3 2dzbrfkr678 2f56jxawrld 2ffk22vzqvd 4efw8gffbs 4uxft1oas9 5syd562mls 6h69cw7xw8 78yb95wdk8 9phse9qlcu b26gv159xx btjd0osn3j d0ndyunsph d8yi4qspa2 demir8bg5t dw500tir35 dzp26mfa37 kogcz0b5kx mcfziw4je3 ow0trbi0bz oy79tfpxe sddjxcqxdi st0o6y134h t0h95kj4ag t3j3yvjoad tbrmm2ipua w1ojaeg31n wcmjua6lcw xc46jzkvgk xlbimbdd50 znc0oyboxg'],
		['Round', '107s9wiyk27 10d7g1ar3d7 10ndwrm4nar 113ogycpq9u 11kvlahr33c 11t008wqxom 16gqzs2k1u1 18iijditr6c 1b36rdxl9u3 1c58znrno26 1cx69xyzmns 1d2i40qeayl 1d3b0jb4n1u 1dgxya9u1qe 1e7aormj4fr 1fh9yquohn5 1itcqb17zd1 1jz2ndem9y1 1kmk9m6joia 1lf3fqeljct 1mzxdom00gq 1nsw04hyx26 1pdtwir104j 1qq4ikz8s7x 1s5x06t29kr 1ux2uypkxkr 1uy46lhj4b7 1w4my5g8j33 1xk3zwconut 1xzj8vod3xp 1y1tkwzej8k 1yczilwm3ca 1yr81lydv7n 214159qy9o2 22fvf3tny8o 22nmzlgtvkv 26c174aeox1 28i0608j2zm 294qam47n9e 2c8iqrf6mlt 2e8njpon0xt 2egycbti3gq 2feg64zakgj 2foyh065u3j 2g777bksbab 3o5agvbjyd 5a70qaqcga 8yj7kwm48z b7835ypqgk b88xxxk35j cmhfsildj7 evg370t2j6 gajlaa6stb gngvpw56b5 h50nhr1pli hanfk386uz iegvjbat7i jj6j878rv5 jqm0y5kn1y jtkhoh1s07 jz2nbor88r ko5xrx0pld lwg2mlsdev mndj62agns odxl0xp7c8 rdqz1174bb rnwq8v464i si8w5yovmy vwqyucfp93 xx5gjo9bw1'],
		['Round with a wavy edge', '11cszregeuq 15q9mvbpevz 16d8xs09apa 18e8oxwijp 18o9de717eq 18tfy5fb5in 1c6exnd25q8 1cffhsp1j3n 1e384xd5458 1fxbl3ky1dl 1j8nydx9k21 1n591fe2nfr 1pe81qmra9t 1q7frn7khiq 1qn9fwko86t 1res8fzhao 1tnj9auk5fy 1vv1bbxlf0k 1x941vaucsr 23xcbtnpnxg 23y8cm5obps 243308goza0 278f3ybgi0h 2cajik9b5a6 2cfb4o7sgep 2d6y99hw3j6 2eeh6dvna0i 396kjqs935 5c6ralihha dw6wt6vaj0 joo64m5b1g n53pr1mpja o9rsuiy18d ps1ssslt73 shso4enk8 sn4g7xgkmg t2b18m4qty uqn7aocdx9 vjxsx0wmhb x24kwoedhp zz4bmgcmk9'],
		['Sun shape', '106gmh4d42h 1169ykn9mue 11jhjh9nytx 151i69j29wb 19vn4dek1vi 19x6n932xvi 1azn4nydsrf 1ch8h0coulr 1dn4d2fkccf 1gmy28y57ds 1h1h4mou0de 1ixj0cn1y1s 1k1785x06h5 1las6rbhp3g 1oxso199jyx 1qt24hpmoqw 1qtci5nn4g9 1uto2v9sedq 1vrg2np77uw 28mdbvmmas7 2a8ec5jyf8e 2ap53wvy20x 2deppvhtmjx 2go3m8se19u 446o467q8 a1oj2ko8ax bm7m9be6um bnvbjh8scz enqcacsmgz jcofg5r2ml jhvpes3dmc kzyhcdgsgr m1953i3o3o mm439u4hg6 qtcjcxyhts xc87zkjroc'],
	],
	'satan-sinner': [
		['Round', '11mwjdp5mlh 18duc9zn19i 1kct791y29e 1q4bcc162p3 2d7grdafb3c 3y8lfkfn3f b2h2qodx10 pesmxmqkp7 tic30nd47'],
		['Goat head', '1tdidvxtkdh 1xaj42za3jw 27uoolty9pm v53ril0leh zvavqv5f94'],
	],
	'silver': [
		['Bar', '10meh2sgy8y 12j3up228zj 140rsloxnoj 15edchuaxmx 1639b7mjmuh 16tusjj46nn 1aa68ewbhmu 1dezd68q58g 1f8ij1tu753 1fhmr1xfc1h 1g3vzaapxtq 1i6k7h172cu 1n2so23k4dv 1q1rsvu8nln 1sogclqlpae 1svteej7jeg 1u7omrh5qax 1yfvpyethmy 1ynkv546hv4 22f307a32c1 23bzi75r07j 243oeqnl001 244gvvzgzzf 244jxbabcyc 2586fxwvwdt 274smlek5pl 27y6w5wa0w2 2d8mskirnqm 2dg6owwwbzx 2dsac2p3mh0 2ffc0mryy1t 36inqscvbn 3nx29ukokj 77fhq0clfx a35v69eegu e9vibspdkl ea035rk7r6 emu607ytvz eo7xl4a1uf hi0clqyns6 kmbana9hkg mqolum8qh9 ohe3kdifcg ol5d410yuu pdsqtvwxc9 rom3nyvqf0 u60ni2w62b wttjr254wd xde9da3mpp'],
		['Octagon', '1bk6w8c047n 20cczjnpox0'],
		['Capsule shape', '8y1ybh4m54'],
	],
	'soundcloud': [
		['Cloud', '101o0eo2oz4 10d5csp0br0 10i28s55khr 10l0zi2cb8o 10lb76mv6sf 10ss35h3cy9 10x0yf2zb60 10zm4q2a5te 11ctw3pttiv 11kat8hjj4p 11p89l3lnza 11qda0jdmth 121x91p6491 1238at3vlv4 12apxa3oe78 12e7gb3a1pl 1377da1yccv 13d6websqfe 13f0ngx103n 14813tb9et7 14cqslobi8 14hu2qtc9w1 15jsb9kmxn3 15nktlw8prl 15ptg1qfq8l 15uqa9fpceq 15yksq110s5 16vafpc1axu 1753o3804gc 17d5xg2ajfs 17rwu2ionbs 17xbwz15o3a 186rc2k5sh0 18aacb18kjh 18mq58k85q1 18npyjl4hqm 18xcbjshn3a 18y1tqfxi2f 19hxj2k87vv 19uspbtpozn 1a0usti0ml5 1a11vxsfs71 1apjls3p7ij 1b12s2pme7a 1bb5vsznome 1bgur9nbtti 1brsk6ggtvr 1cl0parb6ua 1coev1qux5q 1cphujs2mf3 1d2gb1jy87a 1d824wngiyw 1de8ocokyzl 1dijqquylvt 1duqymkzx9v 1e5mqfwt2u5 1e7t2kb4vln 1ed98171y2e 1eryfkrtzwu 1fcq8bkpbou 1fiphlhxw1l 1fl14qjuona 1flbl8ysaqe 1fy3b1cbdze 1g312fp4dc0 1g3p6ongol5 1ga7kv4xmn1 1ghp9uoz180 1gopqdd6ech 1gvr9dh131r 1gzmbih1wzy 1h37ce4149x 1hh8pfz48l9 1hk2937sj6l 1hm2gc83agm 1hs78qasag5 1i3tvnv5x6u 1i8w44te9v1 1injd4y9dsu 1ioyy8zml8s 1iqjdz0tlpv 1j4yd6y1uol 1juf1mpeotf 1kz3ay3cpn8 1l2nixi8smz 1l7wp6r5kcy 1l8m4mirqap 1ldtkxc8ou 1lfyyduexqa 1ljye0h0nvw 1lkty3umrkh 1lur9i2xajf 1lxd7e0suec 1m04ad4j2em 1m25in4k0au 1mzlgzeig52 1n29gujh1h5 1n6zasqqjm9 1n9b0b33rna 1o1l5igpz7v 1or8xxofy1 1p5afiqd1pp 1psujwnwkrr 1qqyi0l6ef5 1qrf865qzdw 1qze8pl9mrk 1r8xxb9lwkc 1r9nc29ya27 1rhx2i89da5 1rlrjr1js6d 1rzp7qzzznh 1s4yxq2k4x0 1sh9d4ks52r 1ss7axujyre 1ssv9q1casr 1tcpu34prpf 1tqcis2wwux 1tuhgh4jk6v 1twbrle733o 1u3nhgak9sr 1u42nxmeon3 1u9drrif06 1ujgn40gp6f 1v14tmic9ni 1v65as37tnc 1v6av5taurz 1vd8ctfmkb3 1vie799rlvt 1vntdezp569 1vtfvkr4yzk 1x4b4ps8rui 1x4i5wxh5uv 1x4p251bioq 1x5huckup1s 1xquor7dx4s 1y5zo4kw7mp 1yang453qgm 1yxiehg7ztn 1zc16vkivov 1zhbowgjs7c 1zr9dnpp6ga 1zywp0dss1x 200hsla06cz 200j7gxxspi 20gzkf3ggcq 20v89e52nca 20zifuz7xu5 219dbhjkhlk 21a08hn8ttf 21ftlo0g6o6 21jtly1wrw3 21l42vm6eu0 21moqhqg2o7 21qxbvt24vg 21ry5rmt1iz 21symy42sek 21udkqzfr4k 225ydcn6ocp 229uf8fssv9 22kv6onodno 22q9yxqskjb 22um198fitv 231t6fcolos 23bu3ljtxby 23klc4sta50 23q9volitib 23stusivrnq 23zfvqs25kg 2419icpgma7 251gev9im7o 25chkk2d2l0 25jwiqhl2y5 25t8iizuf28 25tb7xu40td 25tbiivkwy 25uyieag3o9 260hjt1ooyd 260vjfmoo5r 261mwfz4c9 268q84bg7nk 26p6kj3wyqb 26u35wc51bt 27a7zukc7jm 27h09r09oyi 27j5sv57o78 27l5a87hker 27lxpiwtrv7 27t6p65lh2e 27z65j84emo 28498546rpg 285paz6nlih 28eg2tg3nd2 28f32nmc51c 28g60j0ogrq 28ioj5615i1 28vvu945ri9 290e31khi4o 29b7hwdovhz 29op23ox886 29oyxxbfx2h 29ptcgufcak 29r85a71j9x 29utkvcm6a5 2a5g7fs3f1y 2abat1y6c0c 2ajph93co8x 2akhl7hi66h 2ams4vesjz1 2aohwhh0tqu 2asnj72t83i 2au0wh39z0o 2avlkgvbrj4 2ax812pnmih 2b438h89ucl 2b63duqllly 2b6teud1jae 2bcyspsl9ej 2bdxq24dsig 2ber909d1yh 2bqhng6wsdg 2c21zfu5aum 2ceepfb67n1 2cfu73sq337 2d6dt1sbtwk 2dc4hy7kx78 2divdgbkggq 2e2wrfwlm5 2e4ip3nzoai 2eci8qk6ud4 2elcdzlf3zs 2eozmhtymvp 2es7ova85ds 2eyc6d8d7n8 2eyxsijgh7g 2f9fyd5fuw7 2few3vwlf0h 2ff3rgc4fu6 2fhxklc8wpz 2flv6jg15k6 2fvh7b8bzcc 2fwmge7d02q 2fy86o81uo2 2g2qwntwabw 2g9k2krcdsi 2goj46q27v9 2kkyxbl0s8 2lebkqo8du 2wkcmw7yoa 35ljohoxoz 372dm453hw 386mze9ruz 3nptcoeze2 3o01pylfy3 3qng7o9tja 3xmqdm3xzz 3yx2f8g8qs 40l76ylij3 45m7630cea 49cdbwz0g9 4vk8rsttmm 548b7eweqw 5a8iy2t6jc 5fnpaajblz 5iuajixxa6 5qnwbtc1ro 6uuaj7rwyr 72h69h9s4b 73typd2dax 78ws6vvsbl 7cesmff0lr 7h1l4vsfc7 7izu09na3n 7ngh6oxda8 7t0fofim5k 8cevc4ft57 8jvlrdepcd 8txc46r9ot 8xhy8p79g6 90gztifegs 91q9cz5z8k 923ukvz1jq 9e5z385va8 9kxnbxn1an 9voc3kdoyv a030z2071g a1tjfav228 a4uolkm0qu ab6iilqey8 aombo8fyma aq2amzfwxh arw7hnsh5k ayeohn6lv2 b3gq37csqg b3w6ylk210 bf0idkj6n3 bkbjum8psc bspcn7leh5 by780j9g97 c6s7bzfyde c8qy7ylnkv c937vcv8fd ccdktx9wvd cp8n9z8yeu dcj66j33a0 djprdg662j drwro4cjan dtfc76q9go dvtc5gicjt e4w2pxx9d3 e5iod24300 e7dl9hg20m eepce8jufp effdyhzavf eifjjdfnxp erayas2qv2 f0q0m0tafx fqdfa1t3p3 fvwpd6cg0y fxffiw3wjc g08cuiteho g0fn4kwuuh gd5ajk294f hjhsd13ig5 hme7hslpph hs64nmev9d i1kouvpusz i8x4r98w07 ihjttihw77 jr9jymxynm jvhmmur3uh k33283mfir k6wv8c8w0b kj5z107hw6 l6zgbra8ko l9ccysmop7 lclwhrhghr lwp31vsiwz m8jvcbvjb2 me5h2w8jch mhdex0x9ru mndtqr459d ne1rfkwwkd nwmkolvybt o36g9507ke o6gigxlyo0 o772gcg9wp obt294ejfv odll2l85ta ok72fv160k ovu0z7rmtr pb5720jq7v pf4pvoldau pox1wdn4ff pwawddebwn r5hbf71e0c r7kgu75iih rbhqz677ff rcpg55d354 rdyfoz3i3n rezj1vl7hu ri3nem8pzr royr4vtcw0 s9wcq6ubbs sa7zov19rx sfw1vy2w7r t8hre6q5h5 tabhwi1b00 tu15oaned9 tunto87dw8 txoh3471i7 u4zhiar62e ue67kbgil0 uh6k28mmp1 uimxaul0j1 uw30pi158 v5eia7zafp veiyy3ibal vr1x9jkbpg wb4knjpon ws5uiy19jt wwqvte9y6b x7mu68td24 x8f1ntvak8 xc6tp3iqvo xil37ede10 y4hgbnrqlx y5ctkba3sp y68ascofxo yg7i8wu2ma ymunpbf4bu yuax96gd3j yz01oc3ilw yzfxlb379x zbrzd4a7b1 zv7hah17rx zyh8gzwehg'],
		['Flat base with the word SOUNDCLOUD', '105x83atw6i 13kbf2ny41m 13pmrybhxz5 13qisoh4dqj 14guh8prvxo 15aqppovfiv 18cdf4jov1r 19zrhluyax5 1bhy37tkqbt 1bmbho9log6 1byl468zyb2 1d66i73y07c 1ea3r3ymey7 1fmwq0dbdwc 1gfb51cdsw7 1h9q5k2e7wx 1hp1lfckuzd 1htc0d8e20n 1igimqjr4am 1itmtd4e700 1jbm1f1gvt2 1kwy8bl4tex 1l06oqnlmyn 1nqhckmaamn 1rd2kxuke64 1rmit5f8i7i 1so5ymxcqes 1uhxs9m2xla 1urpdhcxer5 1ww085etim1 1x2wsfczdr8 1x3agisjxwj 1xbgcwzj0ts 1xsf9q70d5i 1y6pf3eu1u5 1ytz4y9qbvp 1zodtq4a4ad 20q8kq6nn7b 20xmooasanu 21n8ekytaqe 22xkxnyj0oy 23tt25whxzd 24jc09qbls4 25pe24imgxl 27f10j3je6d 27j8on08fx1 285c34j9nb2 296hx3ojshu 29qyfvigpf9 29vpd10hdd1 2bic2ku10a4 2cepzhyrsj3 2d1g8qzosfk 2d7a5ubw6ic 2dd85pf9hqn 2f6uh28g17s 2pp1hzmm3w 43pl0aixn0 60sp7wmtlr 6q2la99jj8 87bf2h34q4 87fwlcq8a1 8e9zij1hh0 9n4zd14hog 9tgljf1uqk bucpwbmv2t f7d63zi37x fom7f01paz gi0zeohjah gsqcsjpc3j hviwbdd5sx i4r07h8w2a kqhziua2g5 lzxqfbg2yj mj77jv4g5z nkqjggtnxy owx4tb7hua oyshhsjrg3 qzn6pag3jp r6gz1p2e72 rsl2zpbz2w ssn9k6o4ii vg0rhp773p vrjkl9bb7i w6h8drz2cy zjzucxal4x zu7rawmhon zxk73crwku'],
	],
	'spacex': [
		['Flying saucer', '17az2j24awk 1cgbu7i6rfm 1jwmzrfz2sg 1uhwaoc3d9n 1wqsfa5yiic 24w1u3w3gv4 2aj9jerubey 31fvrhdozc 7yhegfocmc 8qr9hjeyjs apg6e7ne5z bksv2cfpsj iv7k4ekuz1 mj1k23trj6 sbkia53rhf xqyolntvx8 zwnw2ope9p'],
		['Octagon', '154bj7c0yg3 1cnfyrc16pi'],
	],
	'spiderman': [
		['Whole Spiderman', '1110el8rq0h 1qx6szdnm7e 2gnb1hj8wmw bzonr99381'],
		['Oval', 'zmds9qu0eo znks2cg1cg'],
		['Diamond', 'g0llr09ywb'],
	],
	'spongebob': [
		['Tapered', '12i1udou97g 1cmr7xzg1f9 1fh4q1x6h0a 1mzjrqmvbb4 1ocfqpn3476 1pmwv5ms8pm 1v8zyg53icq 1veuk0ul1af 1wtxepyh3xv 2342badm3k1 27d6dfelr7o 2celxgo1wjv 2cx91enivi8 2dy2phg2iuv 2egf7u7wncr 2gcluvrt8ki 529a2br8j6 f6iynyhhs9 inbkm7864m m82vw6ht33'],
		['Square', '1nzsck6x3co 23dkxrm2dxp 2c30b3uu5wg j9irwsfjy4 n2im099t5n'],
	],
	'squid-game': [
		['Mask', '10h7b9rrbgz 112z06egj3s 126totqis1 12fa9ccj76u 12w78tsuviw 151z6rp6gwz 175jnxo3h22 18a6yiex78x 19gj6vqtis4 1aj4bs7r2c6 1emf4au0jqp 1itujx5b7v0 1kcu7o2yewy 1kuskk5o87x 1lqf9n7n76z 1nlxmyneczz 1o1j4yci6ai 1perwdmqmp7 1puqotwic6b 1rrnig4mlnw 1sf06febrei 1vk15visgu1 1xwiasa9hlx 1y1fwabsfq0 22ggw6l2gl6 2328smqgd9z 246fx5yq85m 25dv2r1btua 2740c82yaj8 28a8y67kzxc 2ammg32dsje 2bg0nkk3wio 2c71x87pxkp 2cfs31vvtw 2cwta4kosrq 2dx6tg75rby 2ebeq430q85 2fn8y6wjvtz 2hd8ul87fc 3vabhpltae 4k0u1ve6wz 9cdo1fdg3z 9scgczt3b8 aoww8e0ryn cm4n7nu3yf dqr8yxvolg fd3bv4g5ci hgnkh2mr9c j27l9pto23 jbxvo6u6bs jtk82vsod4 ms8mgdbb1 rgpsuxeh41 rtlh103269 rzgvgppaqf t05oca48wj tb7c1c283 tnktk98s1d umty7z93wn vecxc0tbsw xdduu2uw3d xxrvakgjoz y1gbcrktbs ybdyy8zu6f z77us81vf2 zcbqadp6a2 zpo96q7zla'],
		['Whole guard', '1iywjq6cdur 20d8hpe2o84 238tglo8sq 28e5avqv3qg 2cq0oxsg3j6 bk5m9e2i7n dqvhtweu8a f65sboql3p oe1qj1t7tq ok7a473exg qskbr2pkjz rfezo61de4 y01f2jnjlj'],
		['Three guards', '1ch57sf5h96 1o91hl9vgtz 1zekxjk26hx 25evk4m7gwd'],
	],
	'star': [
		['Star shape', '13efha6h7ct 19rvtaohp9s 1y15wv32w2w 237iuof9nt6 27bxze5br4c 2ghwnl7zmz3 qylpiqv7y9 yuzk37ytkw'],
		['Round with a star', '1ju9bp3p7rq 1mw6zou7g33 24iwit3c9s8 28j6z0x4o0q vshv381m32 xtptu9iscx'],
		['Octagon', 'gszelkndm8'],
		['Six points', 'xt6ghvgvwg'],
	],
	'super-mario': [
		['Face from the front', '11i94hqeh6t 11wbyujkfl9 12yucrmgqij 13gkd2ig6dd 161qjwv1c7 16uv7pz5avg 18467olfqc8 1blka1a0cp9 1c0go8na75h 1j2blnh3rn3 1lomd5dvba2 1md5xz18srh 1mfq1p7ulky 1owmj43g72b 1prq4iragxg 1qiir5b7t5 1rd9wzvquxc 1yb3e1bz4yn 1zb6n9wo091 22rz3tryx1 248pvdz28yk 259xfqml0kt 2752rtyjje5 28cdc2q3k8d 28g9yapn717 28vnq9m22l1 29imy843hp 29nv4oae3xu 2aobz027gg3 2b52fn9t1x8 2c0bqyu9u24 2c7us4vvnhm 3lh9677x4t 47677a0m1f 4avrf151rn 5mbepprj5t 7kstiyew1t 84s93sanp1 8dsgti5b7g 9lprzt1p6 b5vehca9ri bi9no18zt7 bqg8ebkomn ccic32259v cs8p7zocd ep4qvjftkt fhtebci31c fjb715rtut g3of9tkvd2 hoowsnjmx8 iefeajnvgg iqj3a3l36m jo9vxq4dvz m0e46t3n2i mba0hlxdgo n7jufhbkd4 pz1mttshi9 wl2gm61qlr zulp5gab8m'],
		['Face from the side', '10vhdmq3tb3 11wctl6a7ea 1dztcoiz5qf 1mpfld1xgqz 1tgaeyw4tom 234z1xo1oxx 2b9lanjjted 2e9w6el4j0q 2ejp8eju8ps 4wf5z1gy20 4zmoi4t90p 55tg64xxpk 8d941m5m7v 93xr7esoxx fqrm9b8m8j hztc05sqa2 igomh7hcxb nb01cuq1zb trm0c1ykhn zldqzowxby'],
		['Round', '1kpn7lwk2f0'],
	],
	'superman': [
		['Shield shape', '13uigs5okfb 13ztrfn43mz 16potflgw4y 19hhvthzv34 1d4s6alrrsz 1er6ch9f9cl 1fydnsl1lmh 1g4ntn7f0io 1gen8jumv3q 1hc3z6qx07w 1km3hyov4ia 1niqt71feax 1pdacnc59aq 1t9v16rr97p 1vqx8pytq01 1zl7tlsxlhv 21cjpq5y348 22158l5igtq 22gezx9c12n 22joei7mafc 22k1fn5htrt 255yki213ik 283ue0httni 28xi2matm4d 29s399mngv2 2b76idn3tg6 2cte7fbbxdh 2e4zfcaif62 2etvnp3szcl 2euv4rwy908 3kku2bfgyn 89dz1ui5if 8i95unu500 9bsdccpvnd a30oso3f08 dknx6edwa0 dodap53zbg e1ip3mbgzx e2kv6bog00 e54g1pmyqh fpna6cbj2r h8pyknobey i5ebh9buc1 mtr3fimyin oxwodijoj5 srm9w45sr3 t5tkvbgm8w'],
		['Round', '18vhgozjnzc 1pqeb9h3i49'],
	],
	'three-wise-monkeys': [
		['Covers its eyes', '1034d89kty1 1c5sxvlzr4m 1d6zp5mh1s1 1elr8sqapw 1hynoe0q03k 1i2nbj7o6xc 1l09618m14l 1mzuuvdyws2 1oj0wst8p2i 1q9o6e4hq31 1xjcusr3bfy 1zfb7zpsrab 22lhz5x9xp5 278gq5723h0 2bzkbbv43o2 791i1t2yuk 8gwxijmwik etzoo3hhqx hdn1h9phuh liruw1guuw tz1gxsfjy9'],
		['Covers its mouth', '10pqoiw64zt 125ef4u083b 15znbl49wa7 174ggcdrqrg 1anyewqcj22 1gqzgj2q7zx 1h5lfh0n7bz 1ns05i2mwhj 1se3t21jy9r 1sgjiptmqbk 1uvz1lhdx0i 1z4q72y5r9b 22c61fs1362 2693nlynfvg 2aygfr1glof 2b32uy74cwp 2cx58s0hidc 8wyhwjc8e6 ipkb29pv5y lqa0gya3kc r3ek9p4lxg'],
		['Covers its ears', '15wz1g4ke49 1r29a77p34z 1rdchp5ue9a 1xua8kw1515 21rpae6chgb 2e7a7wtafr9 3ud6f8k1zt 49qa7n7rth 4wpj943nfe 6d9g982r7p 7dl22tw7uf 91upd76uqd bozz1a6wrf reag27lprw sibih4psne'],
	],
	'tiktok': [
		['Square', '1bc1542q1n4 1eq1e59w4kv 1gvcpi809vh 1h5y6app7wk 1jhorrblik8 1jno4qui8m0 1kqg351w9j5 1lbsl55l67s 1n8f1td8idh 1nijsybnlqu 1pjj19o1sj8 1tesk0v82qx 1ucolmb88xr 1v4shl11cg8 1xah88e63zt 1xs6m7dt8ts 23bh5sbbldv 23qrw5v0a29 240gkwf45q2 24p8z0ppjcf 29vwmkbh5h5 2c9zs4k219o 2fcy0xfj7dz 2p5oi9b6em 3ra2p2y2p0 89ogb8qlh4 9u37sig23r bmpiueie5u dpiwa8hhgl oif9p0o09h ufqd3zirvb'],
		['Round', '1exi7j75cwd 2bfil2ngejo'],
	],
	'transformers': [
		['Autobot', '1yrho3mvk7c 280zn6hcliq 2byylx6vz4z 7jnb4mmh1o eibem9ep77 fpgwwbki3b'],
		['Decepticon', '146l02emg2v 1u004w6e5pq 22o82fzo4cv'],
		['Round', '23kzt0v0pvy'],
		['Wide head', 'waaevhltx7'],
		['Head with ears', '14mjkilcn76'],
	],
	'tulip': [
		['Round with a tulip', '1aqruvmrrer 2daq796nwco uqd5v7egls'],
		['Tulip shape', '1pdq8117h3m 1s0h99ezrfz 1x0umdgvgei'],
	],
	'twitter': [
		['Square', '135ojuaxncc 1o320vf1w73 1yek3bgr8ni 23t5u9ecrev 2bqqul4di4i 4gj0w63lj8 5k1rrlnovc d0apy6kop8 ewqtt7rryx'],
		['Round', 'gf42368hoz'],
	],
	'versace': [
		['Round', '12jgtowqjme 14yuyau5ekl 15gi0vnbxqe 19c25dh5h7u 1g3znonxuet 1gtwfsvdhf8 1h1g55bhcuv 1h82bdiqqm8 1hw8q589sjt 1i6pa8uh649 1loa91s7t5v 1wsfvjabdo0 20ntxcmwqiw 21z93sygf77 277quwql3d5 2fidrp6ozt7 2gn0nzf2yzm 7kkzx2zrrm 8ycn72h1nm 9nu7cc4oee e83tz1c1on ed27zapxh4 ex5t2sa5hg l1y2o8eplh l8ytlpm1yf lfcm6r3efg sqgx3c3rcw xxyp16jtpy'],
		['Medusa head', '108lm2ul99y 16l6opqt5mr 1et6pa1uhkb 1nqyb6bs9j4 2f7dzxh1ykf b02iy8hatq e6waglr9tm ln2vnvkgv3 tshbojv3wv vvzlpc6dl0'],
		['Round with a V', '1gcas48lz2f i46vjgzdzc'],
		['Shield', 'wj5peoc88o'],
	],
	'warrior': [
		['Tall', 'rwp0jlm0an'],
		['Wide', '9q56l2xd4g'],
	],
	'wolf': [
		['Wolf head', '12dw3t2sd17 12uwwtj95h7 1grsbcgp176 1jer3orpdzy 1vfom4thita 1y2h7rwwrgt 28unovy2pz1 7c7iep39pq 7vhrsttg4o 9s0qm0bcx3 9znq7wznyb b02ynlug2c cxevnwhneu f4biv722p2 ilu919129u jxwivtwt6d n317labfdp nwqu40nj68 o9xpboja83 slede20c0h'],
		['Round with a howling wolf', '11j2ocwqvrk 15mv8fophdj 1emozf60tif 1hy3yjrwhum 1joccbnq7y6 1ktgy24tozo 1s8u38lsvdl 20znu3blnkd 29jggngq477 2fzhjbqkolw 9uqsgywh9e a37171d8m0 egcy0ms2va tb4wplvqmt uxdpr45dhs'],
		['Pentagon', 'lvspyr8akc'],
	],
};

/** Looked at, but the photo doesn't show which design it is. The automatic sorting leaves these alone. */
export const UNCLEAR_PILLS = '135ucy256gp 16vnulprhhf 19fd6lne4d9 19h9ezpymub 19j0a9tctvk 19sr465zc0q 1buamkt0r59 1bxd39eqb5h 1c5gwj0m6vp 1ckni2v748t 1ckyeeum9hp 1cumbp8kfbk 1doh4xi1tbh 1e9331od6hs 1fbdqmvwgrb 1g4idy3q5lf 1gsq0drn0s0 1h4b0f7ry2j 1htwpcmd8gk 1mxyvqv2gi4 1p4pbywswfs 1qcuzgztp3j 1r1mqvs8tgj 1rnz00hlewg 1v1tojqoea1 1xfefdsqm38 20kfjsue4mm 20ohu415y0p 21tt00l6efe 22hr7rt9rc6 24trhclgsqx 258uz4w1j31 25cmz022ds9 25ng13wg5iq 25s4vhrwupt 27ic5xak4n2 28hagodye2g 2b20pk3yq3e 2c9rbe78t7g 2d3bpe482ry 2datku4aiio 2dbojv2gipb 2f04nmqyw2w 2ghzubhrioo 4o6nx8jza9 5ri89638la 7oqlaucx7n 9jls9bmouz br9z4so14z djf1zd4ual gaxa48279p h7y5xq0yjk knpn4r8ve3 l3b1ammmvj lq27shvm5b pbld49kuvy phapmvcgys pvywse9tjn qg2hxbpvag qoinl5thvy rd2bmd2z4s rnzkn5etvk u6kto4y2f7 url050c6uo wpepi00y62 x0ovrzng0g yrjvmk8sdk zb61uiv5vj zshe67atdj zyvltnwaf9';
