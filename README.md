# TP Dockerfile — Zayd Kassimi

Travaux pratiques DevOps : écrire de bons Dockerfiles. Six exercices qui montrent
comment fonctionne un Dockerfile : image de base, CMD et ENTRYPOINT, ARG et ENV,
ordre des instructions et cache, `.dockerignore`, et réduction de la taille des images.

> Les commandes ci-dessous se lancent sur un PC avec Docker Desktop. Sur la VM Muse,
> les conteneurs ne peuvent pas démarrer (limitation du sandbox), mais les images
> se téléchargent normalement : les tailles du tableau de l'exercice 6 ont été
> mesurées sur la VM avec `docker pull` puis `docker images`.

## Lancer le TP sur ton PC

Ouvre **Git Bash** (installé avec Git) pour les commandes `docker`, `grep`
et `npm`. Attention : `time` ne marche pas dans Git Bash sur Windows, il
appelle l'horloge Windows au lieu du chronomètre. Pour mesurer un temps,
utilise PowerShell avec `Measure-Command { ... }` (voir exercice 2).

```bash
cd "Documents/Dev Projects/devops-tp-dockerfile-zayd"
git pull origin main
```

Ensuite, fais les exercices dans l'ordre, un par un : chaque section ci-dessous
donne les commandes exactes et le résultat attendu. Quand un exercice est fini,
nettoie avec `docker rm -f <nom>` avant de passer au suivant. Les captures
d'écran à prendre pour le README sont listées tout en bas.

## Structure

- `ex1/` : premier Dockerfile, page web statique servie par nginx.
- `ex2/` : CMD, ENTRYPOINT et les deux formes d'écriture (exec et shell).
- `ex3/` : ARG et ENV.
- `ex4/` : l'ordre des instructions et le cache (application Node.js).
- `ex5/` : le fichier `.dockerignore` (dans `ex4/`).
- `ex6/` : réduire la taille d'une image.

## Exercice 1 — Premier Dockerfile : une page web statique

Le site est dans `ex1/site/index.html`, le Dockerfile dans `ex1/Dockerfile` :

```dockerfile
FROM nginx:alpine
LABEL org.opencontainers.image.authors="Zayd Kassimi"
COPY site/ /usr/share/nginx/html/
EXPOSE 80
```

Commandes :

```bash
cd ex1
docker build -t monsite:1.0 .
docker run -d --name site -p 8080:80 monsite:1.0
# Ouvrir http://localhost:8080
docker image inspect --format "{{.Config.Labels}}" monsite:1.0
docker rm -f site
```

### Résultat

Le site servi par nginx sur `http://localhost:8080` :

![Le site servi par nginx sur localhost:8080](ex1/capture-site.png)

Le label avec le nom de l'auteur :

![Le label avec le nom de l'auteur](ex1/capture-label.png)

### Pourquoi le conteneur démarre-t-il nginx sans CMD ni ENTRYPOINT ?

Parce que l'image de base `nginx:alpine` définit déjà les deux. Vérifié avec
`docker image inspect nginx:alpine` :

- `Entrypoint: [/docker-entrypoint.sh]`
- `Cmd: [nginx -g daemon off;]`

Un Dockerfile qui ne définit ni CMD ni ENTRYPOINT hérite ceux de son image de base.
C'est aussi ce que montre `docker history monsite:1.0` : la dernière couche de
l'image de base contient le CMD.

### Quel est le rôle d'EXPOSE ?

EXPOSE ne fait que documenter le port écouté par l'application (ici le port 80).
Il ne publie rien et n'ouvre aucun port. Si on supprime la ligne `EXPOSE 80`,
on reconstruit et on relance avec `-p 8080:80`, le site reste accessible :
c'est l'option `-p` qui fait la publication, pas EXPOSE.

## Exercice 2 — CMD, ENTRYPOINT et les deux formes d'écriture

### 2.1 CMD seul (`ex2/Dockerfile.cmd`)

```bash
docker build -t salut:cmd -f Dockerfile.cmd .
docker run --rm salut:cmd
# Bonjour le monde
docker run --rm salut:cmd date
# la date s'affiche : CMD a été entièrement remplacée
```

### 2.2 ENTRYPOINT et CMD ensemble (`ex2/Dockerfile.entry`)

```bash
docker build -t salut:entry -f Dockerfile.entry .
docker run --rm salut:entry
# Bonjour le monde
docker run --rm salut:entry les ingénieurs
# Bonjour les ingénieurs
```

Avec un ENTRYPOINT, les arguments donnés après le nom de l'image remplacent `CMD`
et sont ajoutés à l'ENTRYPOINT. L'image se comporte comme une commande que l'on
paramètre.

![Les sorties CMD seul et ENTRYPOINT + CMD](ex2/capture-cmd-entry.png)

|                                  | Sans argument au run       | Avec arguments au run              |
| -------------------------------- | -------------------------- | ---------------------------------- |
| CMD seul                         | Exécute CMD                | Les arguments remplacent CMD       |
| ENTRYPOINT seul                  | Exécute ENTRYPOINT         | Arguments ajoutés à ENTRYPOINT     |
| ENTRYPOINT + CMD                 | ENTRYPOINT suivi de CMD    | ENTRYPOINT suivi des arguments     |

### 2.3 Forme exec ou forme shell (`ex2/Dockerfile.shell` et `ex2/Dockerfile.exec`)

La forme shell (`CMD ping localhost`) lance en réalité
`/bin/sh -c "ping localhost"` : le PID 1 est le shell, pas `ping`.
La forme exec (`CMD ["ping", "localhost"]`) lance `ping` directement en PID 1.
Pour comparer, on construit les deux images et on lance deux conteneurs :

```bash
cd ex2
docker build -t ping:shell -f Dockerfile.shell .
docker build -t ping:exec -f Dockerfile.exec .
docker run -d --name p1 ping:shell
docker run -d --name p2 ping:exec
docker exec p1 ps
docker exec p2 ps
```

Résultat attendu : dans `p1`, le PID 1 est `/bin/sh`, et `ping` est un processus
fils. Dans `p2`, le PID 1 est directement `ping`.

![Le PID 1 dans p1 (shell) et dans p2 (exec)](ex2/capture-ps.png)

Conséquence sur l'arrêt : `p2` s'arrête presque tout de suite, parce que le signal
SIGTERM envoyé par `docker stop` arrive directement sur `ping` (PID 1).
Pour `p1`, le signal arrive sur le shell, qui ne le transmet pas à `ping` :
Docker attend le délai de grâce (10 secondes par défaut) puis force l'arrêt
(SIGKILL). C'est pour ça qu'on préfère la forme exec : le conteneur reçoit
les signaux, s'arrête vite et proprement.

Pour mesurer l'arrêt, `time` ne marche pas dans Git Bash sur Windows : il
appelle l'horloge Windows au lieu du chronomètre. Mesure avec PowerShell :

```powershell
Measure-Command { docker stop p1 }
Measure-Command { docker stop p2 }
docker rm -f p1 p2
```

### Résultat mesuré sur le PC (10 décembre 2026)

Premier essai : `p1` affichait bien PID 1 = `/bin/sh` et `ping` en processus
fils, `p2` affichait PID 1 = `ping` (capture ci-dessus). Deuxième essai :
les deux `ps` affichaient PID 1 = `ping` dans les deux boîtes, parce que le
petit shell d'Alpine remplace parfois lui-même directement par la commande
quand il n'a rien d'autre à faire.

![Le PID 1 dans p1 et p2 au deuxième essai](ex2/capture-ps-run2.png)

Mesures d'arrêt en PowerShell, deuxième essai : `p1` 3,24 secondes,
`p2` 3,33 secondes, quasiment pareil. Normal : cette fois le PID 1 était
`ping` dans les deux boîtes, donc le signal arrivait à `ping` dans les deux
cas, et les 3 secondes sont surtout le temps que Docker lui-même prend pour
faire l'arrêt. L'attente de 10 secondes du cours arrive quand le PID 1 reste
le shell (premier essai). La règle reste vraie : utilise la forme exec,
Docker te prévient lui-même contre la forme shell (avertissement
`JSONArgsRecommended` au build de `ping:shell`).

![Les deux mesures d'arrêt en PowerShell](ex2/capture-stop-powershell.png)

## Exercice 3 — ARG et ENV

`ex3/Dockerfile` :

```dockerfile
ARG ALPINE_VERSION=3.20
FROM alpine:${ALPINE_VERSION}

ARG BUILD_DATE=inconnue
ENV APP_ENV=production
ENV APP_MESSAGE="Image construite le ${BUILD_DATE}"

CMD ["sh", "-c", "echo Environnement : $APP_ENV ; echo $APP_MESSAGE ; cat /etc/alpine-release"]
```

Commandes :

```bash
cd ex3
docker build -t params:1 .
docker run --rm params:1

# Changer les arguments de construction
docker build -t params:2 --build-arg ALPINE_VERSION=3.19 --build-arg BUILD_DATE=2026-11-12 .
docker run --rm params:2

# Changer une variable à l'exécution, sans reconstruire
docker run --rm -e APP_ENV=recette params:2
```

### ARG ou ENV ?

|                                  | ARG                        | ENV                                |
| -------------------------------- | -------------------------- | ---------------------------------- |
| Disponible pendant la construction | Oui                      | Oui (après sa déclaration)         |
| Disponible dans le conteneur     | Non                        | Oui                                |
| Modifiable                       | `docker build --build-arg` | `docker run -e`                    |
| Usage typique                    | Version d'une image de base, date, options de compilation | Configuration de l'application |

Dans cet exercice, `ARG ALPINE_VERSION` est déclaré avant `FROM` pour pouvoir
paramétrer l'image de base. `ENV APP_MESSAGE` reprend `${BUILD_DATE}` : la valeur
de l'ARG est figée dans la variable d'environnement au moment du build, donc
elle reste visible dans le conteneur. En revanche, `APP_ENV` peut être changé
à chaque `docker run -e` sans reconstruire l'image.

### Résultat mesuré sur le PC (10 décembre 2026)

- `params:1` : environnement production, « Image construite le inconnue »,
  Alpine 3.20.10.
- `params:2` (avec `--build-arg ALPINE_VERSION=3.19 --build-arg
  BUILD_DATE=2026-11-12`) : production, « Image construite le 2026-11-12 »,
  Alpine 3.19.9. Le `--build-arg` a changé l'image de base et le message
  gravé dans l'image.
- `params:2` avec `-e APP_ENV=recette` : environnement recette, mais la date
  est restée 2026-11-12 et Alpine 3.19.9. La variable d'environnement change
  au lancement sans reconstruire, la date de build est gravée dans l'image
  et ne bouge plus.

![Les trois lancers : params:1 et params:2](ex3/capture-runs-1.png)

![Le lancer avec APP_ENV=recette](ex3/capture-runs-2.png)

## Exercice 4 — L'ordre des instructions et le cache

L'application Node.js (`api-salles`, Express) est dans `ex4/` :
`package.json`, `server.js`, un mauvais Dockerfile (`Dockerfile.lent`) et le
bon (`Dockerfile`).

Le mauvais ordre copie tout le code avant `npm install` :

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY . .
RUN npm install --omit=dev
EXPOSE 3000
CMD ["node", "server.js"]
```

Le bon ordre copie d'abord `package.json`, installe les dépendances, puis
copie le code :

```dockerfile
FROM node:20-alpine
WORKDIR /app
# 1. Les dépendances, qui changent rarement
COPY package*.json ./
RUN npm install --omit=dev
# 2. Le code, qui change souvent
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
```

Commandes :

```bash
cd ex4
docker build -t api:lent -f Dockerfile.lent .
# Modifiez le message dans server.js, puis reconstruisez :
docker build -t api:lent -f Dockerfile.lent .

docker build -t api:rapide .
# Modifiez à nouveau server.js, puis reconstruisez :
docker build -t api:rapide .
docker run -d --name api -p 3000:3000 api:rapide
# Ouvrir http://localhost:3000
```

Le temps total de chaque build s'affiche à la fin (`[+] Building Xs`).

### Pourquoi le bon ordre est plus rapide ?

Docker met en cache chaque couche. Quand une instruction change, le cache de
cette instruction et de toutes les suivantes est invalidé. Avec le mauvais
ordre, la moindre modification de `server.js` change la couche `COPY . .`,
donc `RUN npm install` est refait à chaque fois (c'est l'étape longue).
Avec le bon ordre, `COPY package*.json` et `RUN npm install` ne changent pas
tant que les dépendances ne changent pas : leur cache est réutilisé, et seule
la copie du code est refaite. Règle à retenir : les instructions qui changent
rarement d'abord, le code qui change souvent à la fin.

### Résultat mesuré sur le PC (10 décembre 2026)

Premiers builds : `api:lent` 27,7 secondes (téléchargement de
`node:20-alpine` inclus), `api:rapide` 6,6 secondes. Après avoir changé le
message de `server.js` en « API des salles v2 » et reconstruit :

- `api:lent` : 5,7 secondes. Le `COPY . .` n'est pas en cache, donc
  `npm install` est refait (4 secondes).
- `api:rapide` : 0,8 seconde. `COPY package*.json` et `npm install` sont en
  `CACHED`, seul le dernier `COPY . .` tourne.

![Les premiers builds](ex4/capture-builds.png)

![Les rebuilds après modification de server.js](ex4/capture-rebuild.png)

L'API lancée avec `api:rapide` répond sur `http://localhost:3000` avec le
nouveau message :

![Le JSON de l'API avec le nouveau message](ex4/capture-api-json.png)

## Exercice 5 — Le fichier `.dockerignore`

Tout le contexte de construction est envoyé au démon Docker, même les fichiers
inutiles. Dans `ex4/`, après un `npm install` en local et la création de
fichiers parasites (`logs/app.log`, `.env`), le contexte contient `node_modules`,
les logs et des secrets :

```bash
cd ex4
mv .dockerignore .dockerignore.bak
npm install
mkdir -p logs && echo "debug" > logs/app.log
echo "SECRET=fausse-cle-123" > .env
docker build --no-cache -t api:ctx . 2>&1 | grep -i "transferring context"
docker run --rm api:ctx ls -a /app
# Remettre le .dockerignore et reconstruire :
mv .dockerignore.bak .dockerignore
docker build --no-cache -t api:ctx . 2>&1 | grep -i "transferring context"
docker run --rm api:ctx ls -a /app
```

Le fichier `ex4/.dockerignore` exclut tout ce qui ne doit pas partir dans
l'image :

```
node_modules
npm-debug.log
logs
.env
.git
Dockerfile*
.dockerignore
```

Après l'avoir remis en place, on reconstruit et on compare : la taille du
contexte transféré diminue fortement, et `ls -a /app` dans le conteneur ne
montre plus `logs` ni `.env`. Effet double : un build plus rapide (moins de
données envoyées au démon) et une image plus propre, sans fichiers parasites
ni secrets.

### Résultat mesuré sur le PC (10 décembre 2026)

Sans `.dockerignore` (renommé temporairement en `.dockerignore.bak`, avec
`node_modules`, `logs/app.log` et un `.env` contenant une fausse clé) :
contexte transféré de 2,62 Mo, et `ls -a /app` dans l'image montre
`node_modules`, `logs`, `.env` et même `.dockerignore.bak`. Avec
`.dockerignore` remis en place : contexte de 101 octets, et `ls -a /app`
ne montre plus que `node_modules`, `package-lock.json`, `package.json` et
`server.js`. Le `node_modules` qui reste est celui installé par
`npm install` pendant le build, pas celui du PC.

![Le contexte sans .dockerignore : 2,62 Mo, secrets dans l'image](ex4/capture-contexte-sans.png)

![Le contexte avec .dockerignore : 101 octets, image propre](ex4/capture-contexte-avec.png)

## Exercice 6 — Réduire la taille d'une image

### 6.1 Comparer les images de base

Commandes :

```bash
docker pull python:3.12
docker pull python:3.12-slim
docker pull python:3.12-alpine
docker images python
```

Tailles mesurées sur la VM le 10 décembre 2026 (Docker 29.10.1) :

| Image               | Taille mesurée | Contenu                                          |
| ------------------- | -------------- | ------------------------------------------------ |
| python:3.12         | 1,12 Go        | Debian complet : compilateurs, outils, nombreuses bibliothèques |
| python:3.12-slim    | 119 Mo         | Debian réduit au strict nécessaire              |
| python:3.12-alpine  | 49 Mo          | Alpine Linux, avec musl au lieu de glibc         |

L'image complète est environ 9 fois plus grosse que `slim` et 23 fois plus
grosse qu'`alpine`. Pour une application Python qui n'a besoin que de
l'interpréteur et de ses dépendances, `slim` ou `alpine` suffisent largement.

### 6.2 Regrouper et nettoyer dans un même RUN

Les deux Dockerfiles de `ex6/` installent le même outil, `curl`, sur
`debian:bookworm-slim`. La version `Dockerfile.gros` sépare les étapes en
trois RUN, la version `Dockerfile.leger` les regroupe en un seul RUN :

```bash
cd ex6
docker build -t curl:gros -f Dockerfile.gros .
docker build -t curl:leger -f Dockerfile.leger .
docker images curl
docker history curl:gros
```

La version `gros` est plus lourde : chaque RUN crée une couche, et la liste des
paquets téléchargée par `apt-get update` reste dans la couche de la première
instruction, même si un RUN suivant la supprime avec `rm -rf`. Dans la version
`leger`, le téléchargement, l'installation et le nettoyage ont lieu dans la
même couche, donc les fichiers temporaires ne sont jamais conservés dans
l'image. Deux règles : regrouper `update` + `install` + nettoyage dans un
seul RUN, et ajouter `--no-install-recommends` pour ne pas installer les
paquets recommandés inutiles.

### Résultat mesuré sur le PC (10 décembre 2026)

`docker images curl` :

| Image      | Disk usage | Content size |
| ---------- | ---------- | ------------ |
| curl:gros  | 171 Mo     | 49,4 Mo      |
| curl:leger | 130 Mo     | 32,9 Mo      |

La version légère est plus petite de 41 Mo sur le disque, parce que la liste
des paquets et les paquets recommandés ne restent pas dans l'image.

![docker images curl : gros contre léger](ex6/capture-images-curl.png)

## Captures d'écran

Toutes les captures sont dans le repo, collées dans les sections ci-dessus :
exercice 1 (site et label), exercice 2 (`ps` et mesures d'arrêt), exercice 3
(les trois lancers), exercice 4 (builds, rebuilds et JSON de l'API),
exercice 5 (contexte avant et après `.dockerignore`), exercice 6
(`docker images curl`).

## Auteur

Zayd Kassimi
