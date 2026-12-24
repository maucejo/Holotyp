/**
 * Common words of the languages of the extension, folded and of at least three letters. They would
 * bring unrelated notes together, above all in a small base, where frequencies tell little.
 */
export const stopWords = new Set(
  `
  about above after again all also and any are because been before being below between both but can cannot could did
  does doing down during each else etc few for from further had has have having her here him his how however into its
  itself just let less like many may more most much must new nor not now off once one only other our out over own per
  same several shall she should since some such than that the their them then there these they this those through thus
  too two under until upon use used uses using very via was well were what when where whether which while who whose why
  will with within without would yet you your

  afin ainsi alors apres assez aucun aucune aussi autre autres aux avant avec avoir bien car cas ceci cela celle celles
  celui certains ces cet cette ceux chaque chez comme comment contre dans depuis des deux doit doivent donc dont elle
  elles encore entre est etait etant etc ete etre eux fait faire faut fois ici ils ils jusqu jusque lequel laquelle les
  lesquels leur leurs lors lorsque mais meme memes mes moins mon notre nos nous ont par parce pas peu peut peuvent plus
  plusieurs plutot pour pourquoi pouvoir puis puisque quand que quel quelle quelles quels quelque quelques qui quoi sans
  selon sera ses seulement soit son sont sous souvent sur tous tout toute toutes tres trois une vers voici voila voir
  vos votre vous

  aber alle allem allen aller alles als also auch auf aus bei beim bereits bis damit dann das dass dem den denn der des
  dessen die dies diese diesem diesen dieser dieses doch dort durch ein eine einem einen einer eines einige fur gegen
  hat haben hier ihr ihre immer ist jede jeder jedes jedoch kann kein keine konnen mehr mit muss nach nicht noch nur
  oder ohne schon sehr sein seine sich sie sind sowie uber und unter vom von vor war was weil wenn werden wie wird wir
  wurde zum zur zwei zwischen

  algo algun alguna algunos ante antes aqui asi aun aunque cada como con contra cual cuales cuando cuanto debe del desde
  donde dos ella ellas ellos entonces entre era eran esa ese eso esta estan estas este esto estos fue fueron hace hacia
  hasta hay las los mas menos mientras mismo misma mucho muy nos nosotros otra otras otro otros para pero poco por
  porque pues puede pueden que quien sea segun ser sido siempre sin sino sobre solo son sus tambien tan tanto tiene
  tienen toda todas todo todos una unas uno unos

  alla alle anche ancora avere che chi ciascun ciascuna come con cosi cui dal dalla dalle dai degli dei del della delle
  dello dove due ecc era essere fra gia gli hanno loro lui mentre molto negli nei nel nella nelle nello non nostro ogni
  oppure perche piu poi puo quale quali quando quanto quella quelle quelli quello questa queste questi questo sia siano
  solo sono sua sue sugli sui sul sulla sulle suo suoi tra tutta tutte tutti tutto una uno

  ainda alem apenas apos aquele aquela aquilo ate cada com como das deve dos duas ela elas ele eles entao entre essa
  essas esse esses esta estao estas este estes foi foram isso isto mais mas mesma mesmo muito nao nas nem nos nossa
  nosso num numa onde outra outras outro outros para pela pelas pelo pelos pode podem porque quais qual quando quem sao
  sem sempre ser seu seus sob sobre sua suas tambem tem todas todos uma umas

  без более бы был была были было быть вам вас весь вот все всего всех где даже для его если есть еще или из-за каждый
  как когда которая которые который которых кто либо лишь между меня мне может можно над надо например нас наш него нее
  нет них ничего один однако она они оно опять перед под после потом потому почти при про раз сам себя сейчас так также
  такие такой там тем теперь тогда того тоже только том тут уже хотя чем через что чтобы эта эти это этого этой этом
  этот
  `.split(/\s+/).filter((word) => word !== ""),
);
