# TP Dockerfile — Zayd Kassimi

Travaux pratiques DevOps : écrire de bons Dockerfiles. Six exercices qui montrent
comment fonctionne un Dockerfile : image de base, CMD et ENTRYPOINT, ARG et ENV,
ordre des instructions et cache, `.dockerignore`, et réduction de la taille des images.

> Les commandes ci-dessous se lancent sur un PC avec Docker Desktop. Sur la VM Muse,
> les conteneurs ne peuvent pas démarrer (limitation du sandbox), mais les images
> se téléchargent normalement : les tailles du tableau de l'exercice 6 ont été
> mesurées sur la VM avec `docker pull` puis `docker images`.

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
LABEL org.opencontainers.image.authors="votre.nom@exemple.ma"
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

|                                  | Sans argument au run       | Avec arguments au run              |
| -------------------------------- | -------------------------- | ---------------------------------- |
| CMD seul                         | Exécute CMD                | Les arguments remplacent CMD       |
| ENTRYPOINT seul                  | Exécute ENTRYPOINT         | Arguments ajoutés à ENTRYPOINT     |
| ENTRYPOINT + CMD                 | ENTRYPOINT suivi de CMD    | ENTRYPOINT suivi des arguments     |

### 2.3 Forme exec ou forme shell (`ex2/Dockerfile.shell`)

```bash
docker build -t ping:shell -f Dockerfile.shell .
docker run -d --name p1 ping:shell
docker exec p1 ps
# Mesurer le temps d'arrêt
time docker stop p1
docker rm -f p1 p2
```

La forme exec (`CMD ["ping", "localhost"]`) lance `ping` directement en PID 1 :
le conteneur reçoit les signaux (SIGTERM) et s'arrête vite. La forme shell
(`CMD ping localhost`) lance en réalité `/bin/sh -c "ping localhost"` : le PID 1
est le shell, pas `ping`, donc le signal n'est pas transmis à `ping` et
`docker stop` doit attendre le délai avant de forcer l'arrêt. C'est pour ça
qu'on préfère la forme exec.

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
# Modifiez le message dans server.js, puis :
time docker build -t api:lent -f Dockerfile.lent .

docker build -t api:rapide .
# Modifiez à nouveau server.js, puis :
time docker build -t api:rapide .
docker run -d --name api -p 3000:3000 api:rapide
# Ouvrir http://localhost:3000
```

### Pourquoi le bon ordre est plus rapide ?

Docker met en cache chaque couche. Quand une instruction change, le cache de
cette instruction et de toutes les suivantes est invalidé. Avec le mauvais
ordre, la moindre modification de `server.js` change la couche `COPY . .`,
donc `RUN npm install` est refait à chaque fois (c'est l'étape longue).
Avec le bon ordre, `COPY package*.json` et `RUN npm install` ne changent pas
tant que les dépendances ne changent pas : leur cache est réutilisé, et seule
la copie du code est refaite. Règle à retenir : les instructions qui changent
rarement d'abord, le code qui change souvent à la fin.

## Exercice 5 — Le fichier `.dockerignore`

Tout le contexte de construction est envoyé au démon Docker, même les fichiers
inutiles. Dans `ex4/`, après un `npm install` en local et la création de
fichiers parasites (`logs/app.log`, `.env`), le contexte contient `node_modules`,
les logs et des secrets :

```bash
cd ex4
npm install
mkdir -p logs && echo "debug" > logs/app.log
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

Après l'avoir créé, on reconstruit et on compare : la taille du contexte
transféré diminue fortement, et `ls -a /app` dans le conteneur ne montre plus
`node_modules`, `logs` ni `.env`. Effet double : un build plus rapide (moins
de données envoyées au démon) et une image plus propre, sans fichiers
parasites ni secrets.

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

## Auteur

Zayd Kassimi
